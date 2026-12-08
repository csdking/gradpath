use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use tauri::{
    http::{Request, Response},
    ipc::{InvokeBody, Request as InvokeRequest},
    Manager, WebviewUrl, WebviewWindowBuilder,
};

const LABEL: &str = "exam-print";
const DOCUMENT: &str = "/exam";
const READY: &str = "/print-ready";
const CSP: &str = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
static PAPER: Mutex<Option<Vec<u8>>> = Mutex::new(None);

pub fn respond(
    context: tauri::UriSchemeContext<'_, tauri::Wry>,
    request: Request<Vec<u8>>,
) -> Response<Vec<u8>> {
    let body = if context.webview_label() == LABEL
        && request.method() == "GET"
        && request.uri().path() == DOCUMENT
    {
        PAPER.lock().ok().and_then(|paper| paper.clone())
    } else {
        None
    };
    Response::builder()
        .status(if body.is_some() { 200 } else { 404 })
        .header("Content-Type", "text/html; charset=utf-8")
        .header("Content-Security-Policy", CSP)
        .header("Cache-Control", "no-store")
        .header("X-Content-Type-Options", "nosniff")
        .body(body.unwrap_or_default())
        .unwrap()
}

#[tauri::command]
pub async fn print_exam_paper(
    window: tauri::Window,
    app: tauri::AppHandle,
    request: InvokeRequest<'_>,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("仅主窗口可以打印试卷".into());
    }
    let InvokeBody::Raw(html) = request.body() else {
        return Err("试卷格式无效".into());
    };
    if html.is_empty()
        || html.len() > crate::export_file::MAX_EXPORT_BYTES
        || std::str::from_utf8(html).is_err()
    {
        return Err("试卷必须是 UTF-8 HTML 文件且不超过 100 MiB".into());
    }
    {
        let mut paper = PAPER.lock().map_err(|err| err.to_string())?;
        if paper.is_some() || app.get_webview_window(LABEL).is_some() {
            return Err("已有试卷打印窗口，请先关闭后重试".into());
        }
        *paper = Some(html.clone());
    }
    let navigation_app = app.clone();
    let triggered = Arc::new(AtomicBool::new(false));
    let result = WebviewWindowBuilder::new(&app, LABEL, WebviewUrl::External("gradpath-print://localhost/exam".parse().unwrap()))
        .title("研路 GradPath · 试卷打印")
        .inner_size(900.0, 760.0)
        .initialization_script(r#"
            window.addEventListener('load', async () => {
              if (window.location.pathname !== '/exam') return;
              await Promise.allSettled([document.fonts.ready, ...Array.from(document.images, img => img.decode())]);
              window.location.replace('/print-ready');
            }, { once: true });
        "#)
        .on_navigation(move |url| {
            let isolated_origin = (url.scheme() == "gradpath-print" && url.host_str() == Some("localhost"))
                || (url.scheme() == "http" && url.host_str() == Some("gradpath-print.localhost"));
            if isolated_origin && url.path() == READY && !triggered.swap(true, Ordering::SeqCst) {
                let app = navigation_app.clone();
                let _ = navigation_app.run_on_main_thread(move || {
                    if let Some(preview) = app.get_webview_window(LABEL) {
                        if let Err(error) = preview.print() {
                            let _ = preview.set_title(&format!("无法打开系统打印：{error}"));
                        }
                    }
                });
            }
            isolated_origin && url.path() == DOCUMENT
        })
        .build();
    match result {
        Ok(preview) => {
            preview.on_window_event(|event| {
                if matches!(event, tauri::WindowEvent::Destroyed) {
                    if let Ok(mut paper) = PAPER.lock() {
                        *paper = None;
                    }
                }
            });
            Ok(())
        }
        Err(error) => {
            if let Ok(mut paper) = PAPER.lock() {
                *paper = None;
            }
            Err(format!("无法打开打印窗口：{error}"))
        }
    }
}
