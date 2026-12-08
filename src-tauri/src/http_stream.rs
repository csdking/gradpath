use crate::{network_error, send_proxy_request, ProxyHttpRequest};
use serde::Serialize;
use std::{
    collections::HashMap,
    future::Future,
    sync::{Arc, LazyLock, Mutex, MutexGuard, PoisonError},
};
use tauri::{async_runtime, ipc::Channel, WebviewWindow};

const MAX_STREAM_BYTES: usize = 4 * 1024 * 1024;
const MAX_ACTIVE_STREAMS: usize = 8;
#[derive(Default)]
struct ActiveStreams(Mutex<HashMap<String, StreamSlot>>);

struct StreamSlot {
    token: Arc<()>,
    handle: Option<async_runtime::JoinHandle<()>>,
}

static ACTIVE: LazyLock<Arc<ActiveStreams>> = LazyLock::new(Arc::default);

struct StreamGuard {
    registry: Arc<ActiveStreams>,
    id: String,
    token: Arc<()>,
}

impl StreamGuard {
    async fn run(self, task: impl Future<Output = ()>) {
        let _guard = self;
        task.await;
    }
}

impl Drop for StreamGuard {
    fn drop(&mut self) {
        let mut slots = self.registry.slots();
        if slots
            .get(&self.id)
            .is_some_and(|slot| Arc::ptr_eq(&slot.token, &self.token))
        {
            slots.remove(&self.id);
        }
    }
}

impl ActiveStreams {
    fn slots(&self) -> MutexGuard<'_, HashMap<String, StreamSlot>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn reserve(self: &Arc<Self>, id: String) -> Result<StreamGuard, String> {
        let mut slots = self.slots();
        if slots.len() >= MAX_ACTIVE_STREAMS || slots.contains_key(&id) {
            return Err("流式请求过多或已在运行".into());
        }
        let token = Arc::new(());
        slots.insert(
            id.clone(),
            StreamSlot {
                token: token.clone(),
                handle: None,
            },
        );
        Ok(StreamGuard {
            registry: self.clone(),
            id,
            token,
        })
    }

    fn start(
        self: &Arc<Self>,
        id: String,
        task: impl Future<Output = ()> + Send + 'static,
    ) -> Result<(), String> {
        let guard = self.reserve(id.clone())?;
        let token = guard.token.clone();
        let (ready, mut start) = async_runtime::channel(1);
        // The future owns the reservation even if it is cancelled before its first poll.
        let handle = async_runtime::spawn(guard.run(async move {
            if start.recv().await.is_some() {
                task.await;
            }
        }));
        let mut slots = self.slots();
        match slots.get_mut(&id) {
            Some(slot) if Arc::ptr_eq(&slot.token, &token) => {
                slot.handle = Some(handle);
                let _ = ready.try_send(());
            }
            _ => {
                drop(slots);
                handle.abort();
            }
        }
        Ok(())
    }

    fn cancel(&self, id: &str) {
        let slot = self.slots().remove(id);
        if let Some(handle) = slot.and_then(|slot| slot.handle) {
            handle.abort();
        }
    }
}

#[derive(Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub(crate) enum StreamEvent {
    Headers { status: u16, content_type: String },
    Chunk { bytes: Vec<u8> },
    Error { message: String },
    Done,
}

async fn stream(
    req: ProxyHttpRequest,
    limit: usize,
    mut emit: impl FnMut(StreamEvent) -> Result<(), String>,
) -> Result<(), String> {
    let mut response = send_proxy_request(req).await?;
    let status = response.status().as_u16();
    let content_type = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or("")
        .to_owned();
    emit(StreamEvent::Headers {
        status,
        content_type,
    })?;
    if !response.status().is_success() {
        return Ok(());
    }
    let mut remaining = limit;
    if response
        .content_length()
        .is_some_and(|size| size > remaining as u64)
    {
        return Err("响应内容超过大小上限".into());
    }
    while let Some(chunk) = response.chunk().await.map_err(network_error)? {
        remaining = remaining
            .checked_sub(chunk.len())
            .ok_or("响应内容超过大小上限")?;
        for bytes in chunk.chunks(8192) {
            emit(StreamEvent::Chunk {
                bytes: bytes.to_vec(),
            })?;
        }
    }
    Ok(())
}

fn main_window(window: &WebviewWindow) -> Result<(), String> {
    if window.label() == "main" {
        Ok(())
    } else {
        Err("仅主窗口可以调用模型接口".into())
    }
}

#[tauri::command]
pub(crate) fn http_proxy_stream(
    window: WebviewWindow,
    request_id: String,
    req: ProxyHttpRequest,
    events: Channel<StreamEvent>,
) -> Result<(), String> {
    main_window(&window)?;
    if request_id.len() > 64
        || request_id.is_empty()
        || !request_id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
    {
        return Err("无效的流式请求编号".into());
    }
    ACTIVE.start(request_id, async move {
        let result = stream(req, MAX_STREAM_BYTES, |message| {
            events.send(message).map_err(|_| "流式连接已关闭".into())
        })
        .await;
        let finish = match result {
            Ok(()) => StreamEvent::Done,
            Err(message) => StreamEvent::Error { message },
        };
        let _ = events.send(finish);
    })
}

#[tauri::command]
pub(crate) fn cancel_http_proxy_stream(
    window: WebviewWindow,
    request_id: String,
) -> Result<(), String> {
    main_window(&window)?;
    ACTIVE.cancel(&request_id);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        io::{BufRead, BufReader, Read, Write},
        net::TcpListener,
        thread,
        time::Duration,
    };

    #[test]
    fn reservations_enforce_capacity_and_old_guards_cannot_remove_reused_ids() {
        let registry = Arc::new(ActiveStreams::default());
        let guards: Vec<_> = (0..MAX_ACTIVE_STREAMS)
            .map(|index| registry.reserve(index.to_string()).unwrap())
            .collect();
        assert!(registry.reserve("extra".into()).is_err());
        registry.cancel("0");
        assert!(registry.reserve("1".into()).is_err());
        let replacement = registry.reserve("0".into()).unwrap();
        drop(guards);
        assert_eq!(registry.slots().len(), 1);
        assert!(Arc::ptr_eq(
            &registry.slots()["0"].token,
            &replacement.token
        ));
        drop(replacement);
        assert!(registry.slots().is_empty());
    }

    #[test]
    fn reservations_drop_before_first_poll_and_after_task_abort() {
        let registry = Arc::new(ActiveStreams::default());
        let unpolled = registry
            .reserve("unpolled".into())
            .unwrap()
            .run(std::future::pending());
        drop(unpolled);
        assert!(registry.slots().is_empty());

        async_runtime::block_on(async {
            let (started, mut received) = async_runtime::channel(1);
            registry
                .start("running".into(), async move {
                    started.try_send(()).unwrap();
                    std::future::pending::<()>().await;
                })
                .unwrap();
            assert_eq!(received.recv().await, Some(()));
            registry.cancel("running");
            assert_eq!(received.recv().await, None);
            assert!(registry.slots().is_empty());
        });
    }

    #[test]
    fn reservations_recover_after_success_panic_and_mutex_poison() {
        let registry = Arc::new(ActiveStreams::default());
        async_runtime::block_on(async {
            let guard = registry.reserve("success".into()).unwrap();
            async_runtime::spawn(guard.run(async {})).await.unwrap();
            assert!(registry.slots().is_empty());

            let guard = registry.reserve("panic".into()).unwrap();
            let handle =
                async_runtime::spawn(guard.run(async { panic!("synthetic stream callback") }));
            assert!(handle.await.is_err());
            assert!(registry.slots().is_empty());
        });
        let guard = registry.reserve("before-poison".into()).unwrap();
        let _ = std::panic::catch_unwind(|| {
            let _slots = registry.slots();
            panic!("synthetic poisoned lock");
        });
        drop(guard);
        assert!(registry.slots().is_empty());
        assert!(registry.reserve("recovered".into()).is_ok());
    }

    fn request(url: String) -> ProxyHttpRequest {
        ProxyHttpRequest {
            method: "POST".into(),
            url,
            headers: HashMap::new(),
            body: None,
            timeout_ms: Some(2_000),
        }
    }

    fn serve(content_type: &'static str, chunks: Vec<Vec<u8>>) -> (String, thread::JoinHandle<()>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        let server = thread::spawn(move || {
            let (mut socket, _) = listener.accept().unwrap();
            socket
                .set_read_timeout(Some(Duration::from_secs(2)))
                .unwrap();
            let mut input = BufReader::new(&socket);
            let mut line = String::new();
            input.read_line(&mut line).unwrap();
            assert!(line.starts_with("POST /v1/chat/completions HTTP/1.1"));
            while !line.is_empty() && line != "\r\n" {
                line.clear();
                input.read_line(&mut line).unwrap();
            }
            let _ = write!(socket, "HTTP/1.1 200 OK\r\nContent-Type: {content_type}\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n");
            for chunk in chunks {
                if write!(socket, "{:x}\r\n", chunk.len())
                    .and_then(|()| socket.write_all(&chunk))
                    .and_then(|()| socket.write_all(b"\r\n"))
                    .is_err()
                {
                    return;
                }
                thread::sleep(Duration::from_millis(10));
            }
            let _ = socket.write_all(b"0\r\n\r\n");
        });
        (format!("http://{address}/v1/chat/completions"), server)
    }

    #[test]
    fn streams_loopback_sse_and_compatible_json_without_decoding_individual_chunks() {
        for (content_type, body) in [
            (
                "text/event-stream",
                "data: {\"content\":\"研路\"}\r\n\r\ndata: [DONE]\r\n\r\n",
            ),
            (
                "application/json",
                "{\"choices\":[{\"message\":{\"content\":\"研路\"}}]}",
            ),
        ] {
            let break_at = body.find('研').unwrap() + 1;
            let (url, server) = serve(
                content_type,
                vec![
                    body.as_bytes()[..break_at].to_vec(),
                    body.as_bytes()[break_at..].to_vec(),
                ],
            );
            let mut bytes = Vec::new();
            let mut headers = None;
            async_runtime::block_on(stream(request(url), MAX_STREAM_BYTES, |event| {
                match event {
                    StreamEvent::Headers {
                        status,
                        content_type,
                    } => headers = Some((status, content_type)),
                    StreamEvent::Chunk { bytes: chunk } => bytes.extend(chunk),
                    _ => unreachable!(),
                }
                Ok(())
            }))
            .unwrap();
            assert_eq!(headers, Some((200, content_type.into())));
            assert_eq!(bytes, body.as_bytes());
            server.join().unwrap();
        }
    }

    #[test]
    fn rejects_unsupported_protocol_and_limits_chunked_response_bytes() {
        let (url, server) = serve(
            "text/event-stream",
            vec![b"data".to_vec(), b": exceeds".to_vec()],
        );
        async_runtime::block_on(async {
            let mut delivered = 0;
            let result = stream(request(url), 8, |event| {
                if let StreamEvent::Chunk { bytes } = event {
                    delivered += bytes.len();
                }
                Ok(())
            })
            .await;
            assert!(result.unwrap_err().contains("大小上限"));
            assert!(delivered <= 8);
            assert!(
                stream(request("file:///tmp/synthetic".into()), 8, |_| panic!(
                    "unexpected event"
                ))
                .await
                .is_err()
            );
        });
        server.join().unwrap();
    }

    #[test]
    fn abort_releases_a_stalled_loopback_response() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        let source = thread::spawn(move || {
            let (mut socket, _) = listener.accept().unwrap();
            socket
                .set_read_timeout(Some(Duration::from_secs(2)))
                .unwrap();
            let mut input = BufReader::new(&socket);
            let mut line = String::new();
            while input.read_line(&mut line).unwrap() > 0 && line != "\r\n" {
                line.clear();
            }
            socket.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nTransfer-Encoding: chunked\r\n\r\n").unwrap();
            assert_eq!(socket.read(&mut [0_u8]).unwrap(), 0);
        });
        async_runtime::block_on(async {
            let (opened, mut received) = async_runtime::channel(1);
            let mut req = request(format!("http://{address}/v1/chat/completions"));
            req.timeout_ms = Some(10_000);
            let handle = async_runtime::spawn(async move {
                stream(req, MAX_STREAM_BYTES, |event| {
                    if matches!(event, StreamEvent::Headers { .. }) {
                        opened.try_send(()).unwrap();
                    }
                    Ok(())
                })
                .await
            });
            assert_eq!(received.recv().await, Some(()));
            handle.abort();
            assert!(handle.await.is_err());
        });
        source.join().unwrap();
    }
}
