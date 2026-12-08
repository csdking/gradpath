use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::Read;
use std::time::Duration;
use tauri::{Manager, ResourceId};
use tauri_plugin_updater::UpdaterExt;

mod credentials;
mod desktop_widgets;
mod exam_print;
mod export_file;
mod media_storage;
mod http_stream;
mod university_storage;

const USER_AGENT: &str = concat!("GradPath/", env!("CARGO_PKG_VERSION"));
const WEB_PAGE_USER_AGENT: &str =
    concat!("GradPath/", env!("CARGO_PKG_VERSION"), " (Mozilla/5.0 compatible)");
const WEBDAV_USER_AGENT: &str = concat!("GradPath/", env!("CARGO_PKG_VERSION"), " WebDAV");

const MAX_PROXY_BODY_BYTES: usize = 16 * 1024 * 1024;
const MAX_FETCH_TEXT_BYTES: usize = 1024 * 1024;
const MAX_RETURNED_CHARS: usize = 18_000;
const MAX_SYNC_PAYLOAD_BYTES: usize = 100 * 1024 * 1024;
const SYNC_META_NAME: &str = "gradpath-sync-meta.json";
const MAX_SYNC_META_BYTES: usize = 1023;
static SYNC_FOLDER_WRITE: std::sync::Mutex<()> = std::sync::Mutex::new(());
const MAX_LOCAL_PDF_BYTES: usize = 100 * 1024 * 1024;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalPdfBytesResult {
    pub file_name: String,
    pub base64_data: String,
    pub size_bytes: u64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxyHttpRequest {
    pub method: String,
    pub url: String,
    #[serde(default)]
    pub headers: HashMap<String, String>,
    pub body: Option<String>,
    pub timeout_ms: Option<u64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxyHttpResponse {
    pub ok: bool,
    pub status: u16,
    pub body: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebDavRequest {
    pub method: String,
    pub url: String,
    pub username: Option<String>,
    pub password: Option<String>,
    #[serde(default)]
    pub headers: HashMap<String, String>,
    pub body: Option<String>,
    pub timeout_ms: Option<u64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WebDavResponse {
    pub ok: bool,
    pub status: u16,
    pub body: String,
    pub etag: String,
    pub last_modified: String,
    pub content_length: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncFolderReadResult {
    pub exists: bool,
    pub content: String,
    pub modified_ms: u64,
    pub size_bytes: u64,
    pub file_path: String,
    pub validator: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncFolderWriteResult {
    pub ok: bool,
    pub file_path: String,
    pub modified_ms: u64,
    pub size_bytes: u64,
    pub validator: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FetchedPageText {
    pub url: String,
    pub title: String,
    pub text: String,
    pub content_type: String,
    pub truncated: bool,
}

fn validate_http_url(url: &str) -> Result<reqwest::Url, String> {
    let raw = url.trim();
    let invalid = || "请输入有效的 HTTP 或 HTTPS 地址（凭据请填写在专用栏）".to_string();
    let (scheme, rest) = raw.split_once("://").ok_or_else(invalid)?;
    if !matches!(scheme.to_ascii_lowercase().as_str(), "http" | "https")
        || rest.is_empty()
        || rest.starts_with(['/', '\\'])
        || raw.chars().any(char::is_control)
    {
        return Err(invalid());
    }
    let parsed = reqwest::Url::parse(raw).map_err(|_| invalid())?;
    if parsed.host().is_none() || !parsed.username().is_empty() || parsed.password().is_some() {
        return Err(invalid());
    }
    Ok(parsed)
}

fn allows_redirect(previous: &[reqwest::Url], url: &reqwest::Url, credential_free: bool) -> bool {
    let Some(original) = previous.first() else {
        return false;
    };
    previous.len() <= 8
        && matches!(url.scheme(), "http" | "https")
        && url.username().is_empty()
        && url.password().is_none()
        && !(url.scheme() == "http" && previous.iter().any(|previous| previous.scheme() == "https"))
        && (credential_free || url.origin() == original.origin())
}

fn http_client(timeout_ms: u64, credential_free: bool) -> Result<reqwest::Client, String> {
    let redirects = reqwest::redirect::Policy::custom(move |attempt| {
        if allows_redirect(attempt.previous(), attempt.url(), credential_free) {
            attempt.follow()
        } else {
            attempt.stop()
        }
    });
    reqwest::Client::builder()
        .timeout(Duration::from_millis(timeout_ms))
        .redirect(redirects)
        .referer(false)
        .build()
        .map_err(|_| "初始化网络客户端失败".to_string())
}

fn network_error(error: reqwest::Error) -> String {
    if error.is_timeout() {
        "网络请求超时"
    } else {
        "网络请求或响应读取失败，请检查连接与接口配置"
    }
    .into()
}

async fn read_response(
    mut response: reqwest::Response,
    limit: usize,
    allow_truncation: bool,
) -> Result<(Vec<u8>, bool), String> {
    let limit_error = || "响应内容超过大小上限".to_string();
    if !allow_truncation && response.content_length().is_some_and(|n| n > limit as u64) {
        return Err(limit_error());
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(network_error)? {
        let remaining = limit - bytes.len();
        if chunk.len() > remaining {
            if !allow_truncation {
                return Err(limit_error());
            }
            bytes.extend_from_slice(&chunk[..remaining]);
            return Ok((bytes, true));
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok((bytes, false))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateMetadata {
    rid: ResourceId,
    current_version: String,
    version: String,
    date: Option<String>,
    body: Option<String>,
    raw_json: serde_json::Value,
}

async fn check_update_endpoint(
    webview: &tauri::Webview,
    endpoint: reqwest::Url,
    timeout: Duration,
    proxy: Option<&reqwest::Url>,
) -> Result<Option<tauri_plugin_updater::Update>, String> {
    let mut builder = webview
        .updater_builder()
        .endpoints(vec![endpoint])
        .map_err(|_| "更新镜像必须使用 HTTPS".to_string())?
        .configure_client(|client| client.https_only(true))
        .timeout(timeout);
    if let Some(proxy) = proxy {
        builder = builder.proxy(proxy.clone());
    }
    let updater = builder
        .build()
        .map_err(|_| "更新服务初始化失败".to_string())?;
    updater.check().await.map_err(|error| match error {
        tauri_plugin_updater::Error::ReleaseNotFound => {
            "could not fetch a valid release json".into()
        }
        other => {
            let detail = other.to_string().to_lowercase();
            if detail.contains("timeout") || detail.contains("timed out") {
                "timeout".into()
            } else {
                "无法连接更新服务或读取更新清单".into()
            }
        }
    })
}

async fn first_valid_update<T, F, Fut>(
    endpoints: Vec<String>,
    mut check: F,
) -> Result<Option<T>, String>
where
    F: FnMut(reqwest::Url) -> Fut,
    Fut: std::future::Future<Output = Result<Option<T>, String>>,
{
    if !(1..=2).contains(&endpoints.len()) {
        return Err("更新端点数量无效".into());
    }
    let endpoints = endpoints
        .iter()
        .map(|url| {
            let url = validate_http_url(url)?;
            if url.scheme() != "https" {
                return Err("更新端点必须使用 HTTPS".to_string());
            }
            Ok(url)
        })
        .collect::<Result<Vec<_>, _>>()?;

    let mut last_error = String::new();
    for endpoint in endpoints {
        match check(endpoint).await {
            Ok(result) => return Ok(result),
            Err(error) => last_error = error,
        }
    }
    Err(last_error)
}

#[tauri::command]
async fn check_app_update(
    webview: tauri::Webview,
    endpoints: Vec<String>,
    timeout: u64,
    proxy: Option<String>,
) -> Result<Option<UpdateMetadata>, String> {
    desktop_widgets::require_main(webview.label())?;
    let proxy = proxy.as_deref().map(validate_http_url).transpose()?;
    let timeout = Duration::from_millis(timeout.clamp(250, 60_000));
    let result = first_valid_update(endpoints, |endpoint| {
        check_update_endpoint(&webview, endpoint, timeout, proxy.as_ref())
    })
    .await?;
    Ok(result.map(|update| UpdateMetadata {
        current_version: update.current_version.clone(),
        version: update.version.clone(),
        date: update
            .raw_json
            .get("pub_date")
            .and_then(|value| value.as_str())
            .map(str::to_owned),
        body: update.body.clone(),
        raw_json: update.raw_json.clone(),
        rid: webview.resources_table().add(update),
    }))
}

/// 桌面端统一 HTTP 代理，用于绕开 WebView CORS 限制调用搜索引擎接口
#[tauri::command]
async fn http_proxy_request(window: tauri::WebviewWindow, req: ProxyHttpRequest) -> Result<ProxyHttpResponse, String> {
    desktop_widgets::require_main(window.label())?;
    let resp = send_proxy_request(req).await?;
    let status = resp.status().as_u16();
    let ok = resp.status().is_success();
    let (bytes, _) = read_response(resp, MAX_PROXY_BODY_BYTES, false).await?;
    let body = String::from_utf8_lossy(&bytes).into_owned();

    Ok(ProxyHttpResponse { ok, status, body })
}

async fn send_proxy_request(req: ProxyHttpRequest) -> Result<reqwest::Response, String> {
    let target_url = validate_http_url(&req.url)?;
    let timeout_ms = req.timeout_ms.unwrap_or(18_000).clamp(250, 120_000);

    let method_upper = req.method.trim().to_uppercase();
    let method = match method_upper.as_str() {
        "GET" => reqwest::Method::GET,
        "POST" => reqwest::Method::POST,
        _ => return Err("不支持的 HTTP 请求方法".into()),
    };

    // Cross-origin redirects are only safe for public, bodyless requests.
    let public = method == reqwest::Method::GET
        && req.body.is_none()
        && target_url.query().is_none()
        && req
            .headers
            .keys()
            .all(|key| matches!(key.to_ascii_lowercase().as_str(), "accept" | "user-agent"));
    let client = http_client(timeout_ms, public)?;
    let mut builder = client.request(method, target_url);
    let mut has_ua = false;
    for (k, v) in &req.headers {
        if k.eq_ignore_ascii_case("user-agent") {
            has_ua = true;
        }
        builder = builder.header(k.as_str(), v.as_str());
    }
    if !has_ua {
        builder = builder.header("User-Agent", USER_AGENT);
    }
    if let Some(payload) = req.body {
        builder = builder.body(payload);
    }

    builder.send().await.map_err(network_error)
}

fn find_ascii_ci(haystack_lower: &str, needle: &str, start: usize) -> Option<usize> {
    haystack_lower[start..].find(needle).map(|pos| start + pos)
}

fn strip_html_block_tag(html: &str, tag: &str) -> String {
    let open_pat = format!("<{}", tag);
    let close_pat = format!("</{}>", tag);
    let mut out = String::with_capacity(html.len());
    let mut rest = html;

    loop {
        let lower = rest.to_ascii_lowercase();
        let Some(start) = find_ascii_ci(&lower, &open_pat, 0) else {
            out.push_str(rest);
            break;
        };
        out.push_str(&rest[..start]);
        if let Some(end_rel) = find_ascii_ci(&lower, &close_pat, start) {
            rest = &rest[end_rel + close_pat.len()..];
        } else {
            break;
        }
    }
    out
}

fn extract_html_title(html: &str) -> String {
    let lower = html.to_ascii_lowercase();
    let Some(open_start) = lower.find("<title") else {
        return String::new();
    };
    let Some(gt_rel) = lower[open_start..].find('>') else {
        return String::new();
    };
    let content_start = open_start + gt_rel + 1;
    let Some(close_rel) = lower[content_start..].find("</title>") else {
        return String::new();
    };
    decode_html_entities(html[content_start..content_start + close_rel].trim())
}

fn decode_html_entities(text: &str) -> String {
    text.replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
}

fn html_to_plain_text(html: &str) -> String {
    let mut cleaned = strip_html_block_tag(html, "script");
    cleaned = strip_html_block_tag(&cleaned, "style");
    cleaned = strip_html_block_tag(&cleaned, "noscript");
    cleaned = strip_html_block_tag(&cleaned, "svg");

    let mut plain = String::with_capacity(cleaned.len() / 2);
    let mut in_tag = false;
    let mut tag_buf = String::new();

    for ch in cleaned.chars() {
        if in_tag {
            if ch == '>' {
                in_tag = false;
                let tag_lower = tag_buf.trim().to_ascii_lowercase();
                if tag_lower.starts_with("br")
                    || tag_lower.starts_with("/p")
                    || tag_lower.starts_with("/div")
                    || tag_lower.starts_with("/li")
                    || tag_lower.starts_with("/h")
                    || tag_lower.starts_with("/tr")
                {
                    plain.push('\n');
                }
                tag_buf.clear();
            } else if tag_buf.len() < 48 {
                tag_buf.push(ch);
            }
        } else if ch == '<' {
            in_tag = true;
            tag_buf.clear();
        } else {
            plain.push(ch);
        }
    }

    let decoded = decode_html_entities(&plain);
    let mut lines = Vec::new();
    for raw_line in decoded.lines() {
        let trimmed = raw_line.split_whitespace().collect::<Vec<_>>().join(" ");
        if !trimmed.is_empty() {
            lines.push(trimmed);
        }
    }
    lines.join("\n")
}

/// 抓取指定网页的正文纯文本（用于一键送去题库生成题目）
#[tauri::command]
async fn fetch_url_text(window: tauri::WebviewWindow, url: String) -> Result<FetchedPageText, String> {
    desktop_widgets::require_main(window.label())?;
    let target_url = validate_http_url(&url)?;
    let client = http_client(15_000, target_url.query().is_none())?;
    let resp = client
        .get(target_url.clone())
        .header("User-Agent", WEB_PAGE_USER_AGENT)
        .send()
        .await
        .map_err(network_error)?;

    let status = resp.status();
    if !status.is_success() {
        return Err(format!("目标网页返回状态码 {}", status.as_u16()));
    }

    let content_type = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("text/plain")
        .to_string();

    if content_type
        .to_ascii_lowercase()
        .contains("application/pdf")
    {
        return Err(
            "目标链接为 PDF 二进制文件，建议下载后直接在「题库 → PDF 出题」导入切片解析"
                .to_string(),
        );
    }

    let (bytes, byte_truncated) = read_response(resp, MAX_FETCH_TEXT_BYTES, true).await?;
    let raw_text = String::from_utf8_lossy(&bytes).into_owned();

    let is_html = content_type.to_ascii_lowercase().contains("text/html")
        || raw_text.trim_start().starts_with('<');
    let title = if is_html {
        extract_html_title(&raw_text)
    } else {
        String::new()
    };
    let clean_text = if is_html {
        html_to_plain_text(&raw_text)
    } else {
        raw_text
    };

    let char_count = clean_text.chars().count();
    let truncated = byte_truncated || char_count > MAX_RETURNED_CHARS;
    let text = if truncated {
        clean_text.chars().take(MAX_RETURNED_CHARS).collect()
    } else {
        clean_text
    };

    Ok(FetchedPageText {
        url: target_url.to_string(),
        title,
        text,
        content_type,
        truncated,
    })
}

fn validate_sync_file_name(file_name: &str) -> Result<&str, String> {
    let trimmed = file_name.trim();
    match trimmed {
        "gradpath-sync.json" | "gradpath-rollback.json" | SYNC_META_NAME => Ok(trimmed),
        _ => Err("仅允许读写应用同步文件".to_string()),
    }
}

fn validate_existing_folder(folder_path: &str) -> Result<std::path::PathBuf, String> {
    let trimmed = folder_path.trim();
    if trimmed.is_empty() {
        return Err("请先选择云盘同步文件夹路径".to_string());
    }
    let path = std::path::PathBuf::from(trimmed);
    if !path.is_absolute() {
        return Err("同步文件夹路径必须为绝对路径".to_string());
    }
    #[cfg(windows)]
    export_file::validate_directory(&path)
        .map_err(|e| format!("无法访问同步文件夹（请确认云盘目录已就绪）：{}", e))?;
    #[cfg(not(windows))]
    {
        let meta = std::fs::metadata(&path)
            .map_err(|e| format!("无法访问同步文件夹（请确认云盘目录已就绪）：{}", e))?;
        if !meta.is_dir() {
            return Err("所选同步路径不是有效的文件夹".to_string());
        }
    }
    Ok(path)
}

fn system_time_to_ms(time: std::io::Result<std::time::SystemTime>) -> u64 {
    time.ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis().min(u128::from(u64::MAX)) as u64)
        .unwrap_or(0)
}

/// 桌面端 WebDAV 代理，支持 OPTIONS / PROPFIND / MKCOL / HEAD / GET / PUT 及 Basic Auth
#[tauri::command]
async fn webdav_request(window: tauri::WebviewWindow, req: WebDavRequest) -> Result<WebDavResponse, String> {
    desktop_widgets::require_main(window.label())?;
    webdav_request_core(req).await
}

async fn webdav_request_core(req: WebDavRequest) -> Result<WebDavResponse, String> {
    let target_url = validate_http_url(&req.url)?;
    let timeout_ms = req.timeout_ms.unwrap_or(20_000).clamp(250, 60_000);

    let method_upper = req.method.trim().to_uppercase();
    let method = match method_upper.as_str() {
        "OPTIONS" | "PROPFIND" | "MKCOL" | "HEAD" | "GET" | "PUT" => {
            reqwest::Method::from_bytes(method_upper.as_bytes())
                .map_err(|e| format!("构造 WebDAV 请求方法失败：{}", e))?
        }
        _ => return Err("不支持的 WebDAV 方法".into()),
    };

    let limit = if target_url.path_segments().and_then(|mut path| path.next_back()) == Some(SYNC_META_NAME) {
        MAX_SYNC_META_BYTES
    } else {
        MAX_SYNC_PAYLOAD_BYTES
    };
    if let Some(ref payload) = req.body {
        if payload.len() > limit {
            return Err("同步数据包超过安全上限，无法上传".to_string());
        }
    }

    let client = http_client(timeout_ms, false)?;
    let mut builder = client.request(method, target_url);
    let mut has_ua = false;
    for (k, v) in &req.headers {
        if k.eq_ignore_ascii_case("user-agent") {
            has_ua = true;
        }
        builder = builder.header(k.as_str(), v.as_str());
    }
    if !has_ua {
        builder = builder.header("User-Agent", WEBDAV_USER_AGENT);
    }

    if let Some(ref user) = req.username {
        let user_trimmed = user.trim();
        if !user_trimmed.is_empty() {
            builder = builder.basic_auth(user_trimmed, req.password.as_deref());
        }
    }

    if let Some(payload) = req.body {
        builder = builder.body(payload);
    }

    let resp = builder.send().await.map_err(network_error)?;

    let status = resp.status().as_u16();
    let ok = resp.status().is_success();
    let etag = resp
        .headers()
        .get("etag")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();
    let last_modified = resp
        .headers()
        .get("last-modified")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();

    let header_size = resp.headers().get("content-length")
        .and_then(|value| value.to_str().ok()).and_then(|value| value.parse::<u64>().ok());
    let (bytes, _) = read_response(resp, limit, !ok).await?;
    let total_len = header_size.unwrap_or(bytes.len() as u64);
    let body = if ok {
        String::from_utf8(bytes).map_err(|_| "同步文件不是有效的 UTF-8")?
    } else {
        String::from_utf8_lossy(&bytes).into_owned()
    };

    Ok(WebDavResponse {
        ok,
        status,
        body,
        etag,
        last_modified,
        content_length: total_len,
    })
}

#[cfg(windows)]
use export_file::sync_file_metadata as folder_stat;

#[cfg(not(windows))]
fn folder_stat(path: &std::path::Path) -> std::io::Result<Option<std::fs::Metadata>> {
    match std::fs::symlink_metadata(path) {
        Ok(meta) if meta.is_file() => Ok(Some(meta)),
        Ok(_) => Err(std::io::Error::new(std::io::ErrorKind::InvalidInput, "同步文件必须是普通文件")),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

fn folder_validator(meta: &std::fs::Metadata) -> String {
    let stamp = |time: std::io::Result<std::time::SystemTime>| time.ok()
        .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
        .map_or(0, |duration| duration.as_nanos());
    #[cfg(unix)] {
        use std::os::unix::fs::MetadataExt;
        return format!("{:x}-{:x}-{:x}-{:x}-{:x}-{:x}", meta.dev(), meta.ino(),
            stamp(meta.modified()), meta.ctime(), meta.ctime_nsec(), meta.len());
    }
    #[cfg(not(unix))]
    format!("{:x}-{:x}-{:x}", stamp(meta.created()), stamp(meta.modified()), meta.len())
}

fn folder_token(meta: Option<&std::fs::Metadata>) -> String {
    meta.map(folder_validator).unwrap_or_default()
}

fn folder_limit(file_name: &str) -> usize {
    if file_name == SYNC_META_NAME { MAX_SYNC_META_BYTES } else { MAX_SYNC_PAYLOAD_BYTES }
}

fn inspect_sync_folder(
    folder_path: &str,
    file_name: &str,
    stat_only: bool,
) -> Result<SyncFolderReadResult, String> {
    let safe_name = validate_sync_file_name(file_name)?;
    let path = validate_existing_folder(folder_path)?.join(safe_name);
    let metadata = folder_stat(&path).map_err(|err| err.to_string())?;
    let validator = folder_token(metadata.as_ref());
    let size_bytes = metadata.as_ref().map_or(0, |meta| meta.len());
    let limit = folder_limit(safe_name);
    if size_bytes > limit as u64 { return Err("同步文件超过安全上限".into()); }
    let content = if stat_only || metadata.is_none() {
        String::new()
    } else {
        let bytes = export_file::read_file(&path, limit, false).map_err(|err| err.to_string())?
            .ok_or("同步文件已变化，请重试")?;
        if folder_token(folder_stat(&path).map_err(|err| err.to_string())?.as_ref()) != validator {
            return Err("同步文件已变化，请重试".into());
        }
        String::from_utf8(bytes).map_err(|_| "同步文件不是有效的 UTF-8")?
    };
    Ok(SyncFolderReadResult {
        exists: metadata.is_some(),
        content,
        modified_ms: metadata.as_ref().map_or(0, |meta| system_time_to_ms(meta.modified())),
        size_bytes,
        file_path: path.to_string_lossy().into_owned(),
        validator,
    })
}

#[cfg(test)]
fn read_sync_folder_core(folder_path: &str, file_name: &str) -> Result<SyncFolderReadResult, String> {
    inspect_sync_folder(folder_path, file_name, false)
}

#[tauri::command]
async fn read_sync_folder(
    window: tauri::WebviewWindow,
    folder_path: String,
    file_name: String,
    stat_only: Option<bool>,
) -> Result<SyncFolderReadResult, String> {
    desktop_widgets::require_main(window.label())?;
    tauri::async_runtime::spawn_blocking(move || inspect_sync_folder(&folder_path, &file_name, stat_only.unwrap_or(false)))
        .await.map_err(|err| err.to_string())?
}

fn publish_sync_folder(
    folder_path: &str, file_name: &str, content: &str, expected_validator: Option<&str>,
) -> Result<SyncFolderWriteResult, String> {
    use sha2::{Digest, Sha256};
    let safe_name = validate_sync_file_name(file_name)?;
    let limit = folder_limit(safe_name);
    if content.is_empty() || content.len() > limit { return Err("同步文件为空或超过安全上限".into()); }
    let _guard = SYNC_FOLDER_WRITE.lock().map_err(|err| err.to_string())?;
    let path = validate_existing_folder(folder_path)?.join(safe_name);
    let file_path = path.to_string_lossy().into_owned();
    let check = || {
        let actual = folder_token(folder_stat(&path)?.as_ref());
        if expected_validator.is_some_and(|expected| expected != actual) {
            return Err(std::io::Error::new(std::io::ErrorKind::WouldBlock, "同步文件已变化"));
        }
        Ok(())
    };
    match export_file::write_storage_file_checked(&path, content.as_bytes(), check) {
        Ok(()) => {},
        Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
            return Ok(SyncFolderWriteResult { ok: false, file_path, modified_ms: 0, size_bytes: 0, validator: String::new() });
        },
        Err(error) => return Err(error.to_string()),
    }
    // A sync client can replace the path independently after our atomic write.
    // Only bind metadata to an identity whose contents match this write.
    let current = inspect_sync_folder(folder_path, safe_name, false).ok();
    let verified = current.as_ref().filter(|actual| Sha256::digest(actual.content.as_bytes()) == Sha256::digest(content.as_bytes()));
    Ok(SyncFolderWriteResult {
        ok: true,
        file_path,
        modified_ms: verified.map_or(0, |actual| actual.modified_ms),
        size_bytes: content.len() as u64,
        validator: verified.map_or_else(String::new, |actual| actual.validator.clone()),
    })
}

#[cfg(test)]
fn write_sync_folder_core(folder_path: &str, file_name: &str, content: &str) -> Result<SyncFolderWriteResult, String> {
    publish_sync_folder(folder_path, file_name, content, None)
}

#[tauri::command]
async fn write_sync_folder(
    window: tauri::WebviewWindow,
    folder_path: String, file_name: String, content: String, expected_validator: Option<String>,
) -> Result<SyncFolderWriteResult, String> {
    desktop_widgets::require_main(window.label())?;
    tauri::async_runtime::spawn_blocking(move || publish_sync_folder(&folder_path, &file_name, &content, expected_validator.as_deref()))
        .await.map_err(|err| err.to_string())?
}

fn encode_base64_std(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((n >> 18) & 0x3f) as usize] as char);
        out.push(TABLE[((n >> 12) & 0x3f) as usize] as char);
        out.push(if chunk.len() > 1 {
            TABLE[((n >> 6) & 0x3f) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[(n & 0x3f) as usize] as char
        } else {
            '='
        });
    }
    out
}

fn read_local_pdf_core(file_path: &str) -> Result<LocalPdfBytesResult, String> {
    let trimmed = file_path.trim();
    if trimmed.is_empty() {
        return Err("PDF 文件路径不能为空".to_string());
    }
    let path = std::path::Path::new(trimmed);
    if !path.is_absolute() {
        return Err("PDF 路径必须为本地绝对路径".into());
    }
    if !path
        .extension()
        .and_then(|e| e.to_str())
        .map(|ext| ext.eq_ignore_ascii_case("pdf"))
        .unwrap_or(false)
    {
        return Err("仅支持读取 .pdf 格式的本地文件".to_string());
    }
    let meta = std::fs::metadata(path).map_err(|e| format!("无法访问本地 PDF 文件：{}", e))?;
    if !meta.is_file() {
        return Err("目标路径不是有效文件".to_string());
    }
    let size_bytes = meta.len();
    if size_bytes > MAX_LOCAL_PDF_BYTES as u64 {
        return Err("本地 PDF 文件超过 100MB 限制，请拆分后再导入".to_string());
    }
    let mut options = std::fs::OpenOptions::new();
    options.read(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.custom_flags(libc::O_NONBLOCK);
    }
    let file = options
        .open(path)
        .map_err(|_| "无法打开本地 PDF 文件".to_string())?;
    if !file
        .metadata()
        .map_err(|_| "无法检查本地 PDF 文件".to_string())?
        .is_file()
    {
        return Err("目标路径不是常规文件".into());
    }
    let mut bytes = Vec::new();
    file.take(MAX_LOCAL_PDF_BYTES as u64 + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| "读取本地 PDF 字节流失败".to_string())?;
    if bytes.len() > MAX_LOCAL_PDF_BYTES {
        return Err("本地 PDF 文件超过 100MB 限制，请拆分后再导入".into());
    }
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("document.pdf")
        .to_string();
    Ok(LocalPdfBytesResult {
        file_name,
        base64_data: encode_base64_std(&bytes),
        size_bytes: bytes.len() as u64,
    })
}

/// 桌面端安全读取学习资料关联的本地 PDF 字节流，用于直接送入智能组卷
#[tauri::command]
async fn read_local_pdf_bytes(window: tauri::WebviewWindow, file_path: String) -> Result<LocalPdfBytesResult, String> {
    desktop_widgets::require_main(window.label())?;
    read_local_pdf_core(&file_path)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .register_uri_scheme_protocol("gradpath-print", exam_print::respond)
        .register_uri_scheme_protocol("gradpath-widget", desktop_widgets::respond)
        .manage(desktop_widgets::WidgetState::default())
        .on_page_load(|webview, page| {
            if webview.label() == "main" && page.event() == tauri::webview::PageLoadEvent::Started {
                desktop_widgets::close_on_main_exit(webview.app_handle());
            }
        })
        .on_window_event(|window, event| {
            desktop_widgets::on_window_event(window, event);
            if window.label() == "main" && matches!(event, tauri::WindowEvent::CloseRequested { .. } | tauri::WindowEvent::Destroyed) {
                desktop_widgets::close_on_main_exit(window.app_handle());
            }
        })
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_sql::Builder::default().build())
        .invoke_handler(tauri::generate_handler![
            desktop_widgets::open_mini_pomodoro,
            desktop_widgets::close_mini_pomodoro,
            desktop_widgets::update_mini_pomodoro,
            desktop_widgets::mini_pomodoro_action,
            export_file::write_exported_file,
            exam_print::print_exam_paper,
            media_storage::store_media,
            media_storage::load_media,
            media_storage::read_rollback_snapshot,
            media_storage::write_rollback_snapshot,
            media_storage::hash_workspace_bytes,
            http_proxy_request,
            http_stream::http_proxy_stream,
            http_stream::cancel_http_proxy_stream,
            check_app_update,
            credentials::read_credentials,
            credentials::write_credentials,
            fetch_url_text,
            webdav_request,
            read_sync_folder,
            write_sync_folder,
            read_local_pdf_bytes,
            university_storage::replace_university_data
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn user_agents_identify_the_package_version() {
        let base = format!("GradPath/{}", env!("CARGO_PKG_VERSION"));
        assert_eq!(USER_AGENT, base);
        assert_eq!(WEB_PAGE_USER_AGENT, format!("{base} (Mozilla/5.0 compatible)"));
        assert_eq!(WEBDAV_USER_AGENT, format!("{base} WebDAV"));
    }

    #[test]
    fn updater_stops_at_valid_none_and_falls_back_on_failure() {
        use std::future::ready;
        let endpoints = || {
            vec![
                "https://mirror.example/manifest".into(),
                "https://official.example/manifest".into(),
            ]
        };
        tauri::async_runtime::block_on(async {
            let mut calls = Vec::new();
            let current = first_valid_update::<u8, _, _>(endpoints(), |url| {
                calls.push(url);
                ready(Ok(None))
            })
            .await
            .unwrap();
            assert_eq!(current, None);
            assert_eq!(calls.len(), 1);
            let latest = first_valid_update(endpoints(), |url| {
                ready(if url.host_str() == Some("mirror.example") {
                    Err("mirror unavailable".into())
                } else {
                    Ok(Some(2))
                })
            })
            .await
            .unwrap();
            assert_eq!(latest, Some(2));
            let unsafe_endpoints = vec!["http://127.0.0.1/manifest".into(), endpoints().remove(1)];
            let mut attempted_http = false;
            assert!(first_valid_update::<u8, _, _>(unsafe_endpoints, |_| {
                attempted_http = true;
                ready(Ok(None))
            })
            .await
            .is_err());
            assert!(!attempted_http);
        });
    }

    #[test]
    fn redirects_reject_https_downgrade_anywhere_in_history() {
        let url = |url| reqwest::Url::parse(url).unwrap();
        let initial = url("http://localhost/start");
        let secure = url("https://localhost/secure");
        let same_origin = url("http://localhost/next");
        let cross_origin = url("http://example.test/next");
        assert!(allows_redirect(&[initial.clone()], &same_origin, false));
        assert!(allows_redirect(&[initial.clone()], &secure, true));
        assert!(!allows_redirect(&[initial.clone()], &cross_origin, false));
        assert!(!allows_redirect(&[initial, secure], &same_origin, true));
    }

    #[test]
    fn test_validate_http_url() {
        assert!(validate_http_url("https://api.deepseek.com/v1").is_ok());
        assert!(validate_http_url("  http://localhost:11434/api  ").is_ok());
        assert!(validate_http_url("file:///etc/passwd").is_err());
        assert!(validate_http_url("ftp://example.com").is_err());
        assert!(validate_http_url("javascript:alert(1)").is_err());
        assert!(validate_http_url("   ").is_err());
        assert!(validate_http_url("HTTP://[::1]:11434/v1").is_ok());
        assert!(validate_http_url("http://127.0.0.1:8742/normal?q=books").is_ok());
        assert!(validate_http_url("https://").is_err());
        assert!(validate_http_url("http:///example.com").is_err());
        assert!(validate_http_url("https://example.org:invalid/").is_err());
        assert!(validate_http_url("https://reader:synthetic@example.org/").is_err());
        assert!(validate_http_url("https://example.org/\npath").is_err());
    }

    #[test]
    fn response_limit_uses_actual_stream_bytes() {
        use std::io::Write;
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/", listener.local_addr().unwrap());
        let peer = std::thread::spawn(move || {
            for _ in 0..2 {
                let (mut socket, _) = listener.accept().unwrap();
                let mut request = [0; 2048];
                let _ = socket.read(&mut request).unwrap();
                socket.write_all(b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n4\r\nread\r\n4\r\nmore\r\n0\r\n\r\n").unwrap();
            }
        });
        tauri::async_runtime::block_on(async {
            let client = http_client(2_000, true).unwrap();
            let response = client.get(&url).send().await.unwrap();
            assert!(read_response(response, 6, false).await.is_err());
            let response = client.get(&url).send().await.unwrap();
            let (bytes, truncated) = read_response(response, 6, true).await.unwrap();
            assert_eq!(bytes, b"readmo");
            assert!(truncated);
        });
        peer.join().unwrap();
    }

    #[test]
    fn webdav_retains_error_status_when_body_limit_splits_utf8() {
        use std::io::{Read, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/{}", listener.local_addr().unwrap(), SYNC_META_NAME);
        let peer = std::thread::spawn(move || {
            let (mut socket, _) = listener.accept().unwrap();
            let mut request = [0; 2048];
            socket.read(&mut request).unwrap();
            let body = format!("{}同步冲突", "a".repeat(MAX_SYNC_META_BYTES - 1));
            write!(socket, "HTTP/1.1 409 Conflict\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len()).unwrap();
            socket.write_all(body.as_bytes()).unwrap();
        });
        let response = tauri::async_runtime::block_on(webdav_request_core(WebDavRequest {
            method: "GET".into(), url, username: None, password: None,
            headers: HashMap::new(), body: None, timeout_ms: Some(2_000),
        })).unwrap();
        assert!(!response.ok);
        assert_eq!(response.status, 409);
        assert!(response.body.ends_with('\u{fffd}'));
        assert_eq!(response.body.chars().count(), MAX_SYNC_META_BYTES);
        peer.join().unwrap();
    }

    #[test]
    fn pdf_preflight_requires_absolute_regular_file_within_limit() {
        assert!(read_local_pdf_core(" ").is_err());
        assert!(read_local_pdf_core("sample.pdf").is_err());
        let folder = tempfile::tempdir().unwrap();
        let directory = folder.path().join("folder.PDF");
        std::fs::create_dir(&directory).unwrap();
        assert!(read_local_pdf_core(directory.to_str().unwrap()).is_err());
        let oversized = folder.path().join("sample.PDF");
        std::fs::File::create(&oversized)
            .unwrap()
            .set_len(MAX_LOCAL_PDF_BYTES as u64 + 1)
            .unwrap();
        assert!(
            matches!(read_local_pdf_core(oversized.to_str().unwrap()), Err(error) if error.contains("100MB"))
        );
    }

    #[test]
    fn test_validate_sync_file_name() {
        assert_eq!(
            validate_sync_file_name("gradpath-sync.json").unwrap(),
            "gradpath-sync.json"
        );
        assert_eq!(
            validate_sync_file_name("  gradpath-rollback.json ").unwrap(),
            "gradpath-rollback.json"
        );
        assert!(validate_sync_file_name("../secret.txt").is_err());
        assert!(validate_sync_file_name("foo.json").is_err());
        assert!(validate_sync_file_name("").is_err());
    }

    #[test]
    fn test_sync_folder_read_write_roundtrip() {
        let temp_dir =
            std::env::temp_dir().join(format!("gradpath_sync_test_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&temp_dir);
        std::fs::create_dir_all(&temp_dir).unwrap();
        let dir_str = temp_dir.to_string_lossy().into_owned();

        let empty_res = read_sync_folder_core(&dir_str, "gradpath-sync.json").unwrap();
        assert!(!empty_res.exists);

        let write1 = write_sync_folder_core(
            &dir_str,
            "gradpath-sync.json",
            r#"{"version":1,"msg":"first"}"#,
        )
        .unwrap();
        assert!(write1.ok);
        assert!(write1.size_bytes > 0);

        let write2 = write_sync_folder_core(
            &dir_str,
            "gradpath-sync.json",
            r#"{"version":1,"msg":"updated"}"#,
        )
        .unwrap();
        assert!(write2.ok);

        let read_back = read_sync_folder_core(&dir_str, "gradpath-sync.json").unwrap();
        assert!(read_back.exists);
        assert!(read_back.content.contains("updated"));

        assert!(write_sync_folder_core(&dir_str, "../evil.json", "{}").is_err());

        let _ = std::fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn sync_folder_summary_is_bounded_and_main_file_writes_check_the_version() {
        let dir = tempfile::tempdir().unwrap();
        let folder = dir.path().to_str().unwrap();
        let main = "gradpath-sync.json";
        let original = publish_sync_folder(folder, main, "{\"revision\":1}", Some("")).unwrap();
        let stat = inspect_sync_folder(folder, main, true).unwrap();
        assert_eq!(stat.validator, original.validator);
        assert!(stat.exists && stat.content.is_empty());
        assert!(publish_sync_folder(folder, SYNC_META_NAME, "{}", None).unwrap().ok);
        assert!(publish_sync_folder(folder, SYNC_META_NAME, &"x".repeat(MAX_SYNC_META_BYTES + 1), None).is_err());
        let next = publish_sync_folder(folder, main, "{\"revision\":2}", Some(&original.validator)).unwrap();
        assert_ne!(next.validator, original.validator);
        assert!(!publish_sync_folder(folder, main, "{\"revision\":3}", Some(&original.validator)).unwrap().ok);
        assert_eq!(inspect_sync_folder(folder, main, false).unwrap().content, "{\"revision\":2}");
    }

    #[cfg(windows)]
    #[test]
    fn windows_sync_folder_reads_and_writes_use_validated_handles() {
        use std::os::windows::fs::{symlink_dir, symlink_file};
        let temp = tempfile::tempdir().unwrap();
        let dir = temp.path().join("sync");
        std::fs::create_dir(&dir).unwrap();
        let main = "gradpath-sync.json";
        let folder = dir.to_str().unwrap();
        assert!(publish_sync_folder(folder, main, "{}", Some("")).unwrap().ok);
        assert_eq!(inspect_sync_folder(folder, main, false).unwrap().content, "{}");
        assert!(inspect_sync_folder(folder, main, true).unwrap().exists);

        let alias = temp.path().join("alias");
        match symlink_dir(&dir, &alias) {
            Ok(()) => {}
            Err(error) if error.raw_os_error() == Some(1314) => {
                eprintln!("Symbolic link assertions require Developer Mode or symlink privileges.");
                return;
            }
            Err(error) => panic!("Could not create temporary directory link: {error}"),
        }
        let alias = alias.to_str().unwrap();
        assert!(inspect_sync_folder(alias, main, true).is_err());
        assert!(inspect_sync_folder(alias, main, false).is_err());
        assert!(publish_sync_folder(alias, main, "[]", None).is_err());

        let other = temp.path().join("untouched.json");
        let target = dir.join(main);
        std::fs::write(&other, b"[]").unwrap();
        std::fs::remove_file(&target).unwrap();
        symlink_file(&other, &target).unwrap();
        assert!(inspect_sync_folder(folder, main, true).is_err());
        assert!(inspect_sync_folder(folder, main, false).is_err());
        assert!(publish_sync_folder(folder, main, "{}", None).is_err());
        assert!(export_file::write_export(&target, b"{}", "json").is_err());
        assert_eq!(std::fs::read(&other).unwrap(), b"[]");
    }

    #[test]
    fn test_read_local_pdf_core_and_base64() {
        assert_eq!(encode_base64_std(b"Man"), "TWFu");
        assert_eq!(encode_base64_std(b"Ma"), "TWE=");
        assert_eq!(encode_base64_std(b"M"), "TQ==");

        let temp_dir =
            std::env::temp_dir().join(format!("gradpath_pdf_test_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&temp_dir);
        std::fs::create_dir_all(&temp_dir).unwrap();

        let txt_path = temp_dir.join("notes.txt");
        std::fs::write(&txt_path, b"not a pdf").unwrap();
        assert!(read_local_pdf_core(&txt_path.to_string_lossy()).is_err());

        let pdf_path = temp_dir.join("sample_2025.PDF");
        let sample_bytes = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n";
        std::fs::write(&pdf_path, sample_bytes).unwrap();

        let res = read_local_pdf_core(&pdf_path.to_string_lossy()).unwrap();
        assert_eq!(res.file_name, "sample_2025.PDF");
        assert_eq!(res.size_bytes, sample_bytes.len() as u64);
        assert_eq!(res.base64_data, encode_base64_std(sample_bytes));

        let _ = std::fs::remove_dir_all(&temp_dir);
    }
}
