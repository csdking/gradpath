use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::time::Duration;

const MAX_PROXY_BODY_BYTES: usize = 2 * 1024 * 1024;
const MAX_FETCH_TEXT_BYTES: usize = 1024 * 1024;
const MAX_RETURNED_CHARS: usize = 18_000;
const MAX_SYNC_PAYLOAD_BYTES: usize = 16 * 1024 * 1024;
const MAX_LOCAL_PDF_BYTES: usize = 30 * 1024 * 1024;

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
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncFolderWriteResult {
    pub ok: bool,
    pub file_path: String,
    pub modified_ms: u64,
    pub size_bytes: u64,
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

fn validate_http_url(url: &str) -> Result<String, String> {
    let trimmed = url.trim();
    if !(trimmed.starts_with("http://") || trimmed.starts_with("https://")) {
        return Err("仅支持 http:// 或 https:// 协议的网络地址".to_string());
    }
    Ok(trimmed.to_string())
}

/// 桌面端统一 HTTP 代理，用于绕开 WebView CORS 限制调用搜索引擎接口
#[tauri::command]
async fn http_proxy_request(req: ProxyHttpRequest) -> Result<ProxyHttpResponse, String> {
    let target_url = validate_http_url(&req.url)?;
    let timeout_ms = req.timeout_ms.unwrap_or(18_000).clamp(3_000, 30_000);

    let method_upper = req.method.trim().to_uppercase();
    let method = match method_upper.as_str() {
        "GET" => reqwest::Method::GET,
        "POST" => reqwest::Method::POST,
        _ => return Err(format!("不支持的请求方法：{}", req.method)),
    };

    let client = reqwest::Client::builder()
        .timeout(Duration::from_millis(timeout_ms))
        .build()
        .map_err(|e| format!("初始化网络客户端失败：{}", e))?;

    let mut builder = client.request(method, &target_url);
    let mut has_ua = false;
    for (k, v) in &req.headers {
        if k.eq_ignore_ascii_case("user-agent") {
            has_ua = true;
        }
        builder = builder.header(k.as_str(), v.as_str());
    }
    if !has_ua {
        builder = builder.header("User-Agent", "GradPath/0.1");
    }
    if let Some(payload) = req.body {
        builder = builder.body(payload);
    }

    let resp = builder
        .send()
        .await
        .map_err(|e| format!("网络请求失败：{}", e))?;
    let status = resp.status().as_u16();
    let ok = resp.status().is_success();
    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("读取响应数据失败：{}", e))?;
    let slice = if bytes.len() > MAX_PROXY_BODY_BYTES {
        &bytes[..MAX_PROXY_BODY_BYTES]
    } else {
        &bytes[..]
    };
    let body = String::from_utf8_lossy(slice).into_owned();

    Ok(ProxyHttpResponse { ok, status, body })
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
async fn fetch_url_text(url: String) -> Result<FetchedPageText, String> {
    let target_url = validate_http_url(&url)?;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_millis(15_000))
        .build()
        .map_err(|e| format!("初始化网络客户端失败：{}", e))?;

    let resp = client
        .get(&target_url)
        .header("User-Agent", "GradPath/0.1 (Mozilla/5.0 compatible)")
        .send()
        .await
        .map_err(|e| format!("抓取网页失败：{}", e))?;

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

    if content_type.to_ascii_lowercase().contains("application/pdf") {
        return Err("目标链接为 PDF 二进制文件，建议下载后直接在「题库 → PDF 出题」导入切片解析".to_string());
    }

    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("读取网页内容失败：{}", e))?;
    let slice = if bytes.len() > MAX_FETCH_TEXT_BYTES {
        &bytes[..MAX_FETCH_TEXT_BYTES]
    } else {
        &bytes[..]
    };
    let raw_text = String::from_utf8_lossy(slice).into_owned();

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
    let truncated = char_count > MAX_RETURNED_CHARS;
    let text = if truncated {
        clean_text.chars().take(MAX_RETURNED_CHARS).collect()
    } else {
        clean_text
    };

    Ok(FetchedPageText {
        url: target_url,
        title,
        text,
        content_type,
        truncated,
    })
}

fn validate_sync_file_name(file_name: &str) -> Result<&str, String> {
    let trimmed = file_name.trim();
    match trimmed {
        "gradpath-sync.json" | "gradpath-rollback.json" => Ok(trimmed),
        _ => Err("仅允许读写 gradpath-sync.json 或 gradpath-rollback.json".to_string()),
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
    let meta = std::fs::metadata(&path)
        .map_err(|e| format!("无法访问同步文件夹（请确认云盘目录已就绪）：{}", e))?;
    if !meta.is_dir() {
        return Err("所选同步路径不是有效的文件夹".to_string());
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
async fn webdav_request(req: WebDavRequest) -> Result<WebDavResponse, String> {
    let target_url = validate_http_url(&req.url)?;
    let timeout_ms = req.timeout_ms.unwrap_or(20_000).clamp(3_000, 45_000);

    let method_upper = req.method.trim().to_uppercase();
    let method = match method_upper.as_str() {
        "OPTIONS" | "PROPFIND" | "MKCOL" | "HEAD" | "GET" | "PUT" => {
            reqwest::Method::from_bytes(method_upper.as_bytes())
                .map_err(|e| format!("构造 WebDAV 请求方法失败：{}", e))?
        }
        _ => return Err(format!("不支持的 WebDAV 方法：{}", req.method)),
    };

    if let Some(ref payload) = req.body {
        if payload.len() > MAX_SYNC_PAYLOAD_BYTES {
            return Err("同步数据包超过 16MB 安全上限，无法上传".to_string());
        }
    }

    let client = reqwest::Client::builder()
        .timeout(Duration::from_millis(timeout_ms))
        .build()
        .map_err(|e| format!("初始化 WebDAV 客户端失败：{}", e))?;

    let mut builder = client.request(method, &target_url);
    let mut has_ua = false;
    for (k, v) in &req.headers {
        if k.eq_ignore_ascii_case("user-agent") {
            has_ua = true;
        }
        builder = builder.header(k.as_str(), v.as_str());
    }
    if !has_ua {
        builder = builder.header("User-Agent", "GradPath/0.1 WebDAV");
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

    let resp = builder
        .send()
        .await
        .map_err(|e| format!("WebDAV 网络请求失败：{}", e))?;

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

    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("读取 WebDAV 响应数据失败：{}", e))?;
    let total_len = bytes.len() as u64;
    let slice = if bytes.len() > MAX_SYNC_PAYLOAD_BYTES {
        &bytes[..MAX_SYNC_PAYLOAD_BYTES]
    } else {
        &bytes[..]
    };
    let body = String::from_utf8_lossy(slice).into_owned();

    Ok(WebDavResponse {
        ok,
        status,
        body,
        etag,
        last_modified,
        content_length: total_len,
    })
}

fn read_sync_folder_core(
    folder_path: &str,
    file_name: &str,
) -> Result<SyncFolderReadResult, String> {
    let safe_name = validate_sync_file_name(file_name)?;
    let dir = validate_existing_folder(folder_path)?;
    let target_path = dir.join(safe_name);
    let path_str = target_path.to_string_lossy().into_owned();

    let meta = match std::fs::metadata(&target_path) {
        Ok(m) => m,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            return Ok(SyncFolderReadResult {
                exists: false,
                content: String::new(),
                modified_ms: 0,
                size_bytes: 0,
                file_path: path_str,
            });
        }
        Err(e) => return Err(format!("读取同步文件属性失败：{}", e)),
    };

    if !meta.is_file() {
        return Err("目标同步文件不是普通文件".to_string());
    }
    let size_bytes = meta.len();
    if size_bytes > MAX_SYNC_PAYLOAD_BYTES as u64 {
        return Err("云盘目录同步文件超过 16MB 安全上限".to_string());
    }

    let content = std::fs::read_to_string(&target_path)
        .map_err(|e| format!("读取同步文件内容失败：{}", e))?;
    let modified_ms = system_time_to_ms(meta.modified());

    Ok(SyncFolderReadResult {
        exists: true,
        content,
        modified_ms,
        size_bytes,
        file_path: path_str,
    })
}

/// 读取本地云盘同步目录中的白名单同步文件
#[tauri::command]
async fn read_sync_folder(
    folder_path: String,
    file_name: String,
) -> Result<SyncFolderReadResult, String> {
    read_sync_folder_core(&folder_path, &file_name)
}

fn write_sync_folder_core(
    folder_path: &str,
    file_name: &str,
    content: &str,
) -> Result<SyncFolderWriteResult, String> {
    let safe_name = validate_sync_file_name(file_name)?;
    if content.len() > MAX_SYNC_PAYLOAD_BYTES {
        return Err("同步数据包超过 16MB 安全上限，无法写入".to_string());
    }
    let dir = validate_existing_folder(folder_path)?;
    let target_path = dir.join(safe_name);
    let tmp_path = dir.join(format!(".{}.tmp", safe_name));

    std::fs::write(&tmp_path, content.as_bytes())
        .map_err(|e| format!("写入同步临时文件失败：{}", e))?;

    if std::fs::rename(&tmp_path, &target_path).is_err() {
        // Windows 下若目标文件正被网盘客户端占用或 rename 不覆盖，回退为直接覆盖写入并清理临时文件
        let write_res = std::fs::write(&target_path, content.as_bytes());
        let _ = std::fs::remove_file(&tmp_path);
        write_res.map_err(|e| format!("写入云盘同步文件失败：{}", e))?;
    }

    let meta = std::fs::metadata(&target_path)
        .map_err(|e| format!("读取已写入同步文件信息失败：{}", e))?;
    let modified_ms = system_time_to_ms(meta.modified());

    Ok(SyncFolderWriteResult {
        ok: true,
        file_path: target_path.to_string_lossy().into_owned(),
        modified_ms,
        size_bytes: meta.len(),
    })
}

/// 安全写入本地云盘同步目录中的白名单同步文件
#[tauri::command]
async fn write_sync_folder(
    folder_path: String,
    file_name: String,
    content: String,
) -> Result<SyncFolderWriteResult, String> {
    write_sync_folder_core(&folder_path, &file_name, &content)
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
    if !path
        .extension()
        .and_then(|e| e.to_str())
        .map(|ext| ext.eq_ignore_ascii_case("pdf"))
        .unwrap_or(false)
    {
        return Err("仅支持读取 .pdf 格式的本地文件".to_string());
    }
    let meta = std::fs::metadata(path)
        .map_err(|e| format!("无法访问本地 PDF 文件：{}", e))?;
    if !meta.is_file() {
        return Err("目标路径不是有效文件".to_string());
    }
    let size_bytes = meta.len();
    if size_bytes > MAX_LOCAL_PDF_BYTES as u64 {
        return Err("本地 PDF 文件超过 30MB 限制，请拆分后再导入".to_string());
    }
    let bytes = std::fs::read(path)
        .map_err(|e| format!("读取本地 PDF 字节流失败：{}", e))?;
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("document.pdf")
        .to_string();
    Ok(LocalPdfBytesResult {
        file_name,
        base64_data: encode_base64_std(&bytes),
        size_bytes,
    })
}

/// 桌面端安全读取学习资料关联的本地 PDF 字节流，用于直接送入智能组卷
#[tauri::command]
async fn read_local_pdf_bytes(file_path: String) -> Result<LocalPdfBytesResult, String> {
    read_local_pdf_core(&file_path)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_sql::Builder::default().build())
        .invoke_handler(tauri::generate_handler![
            http_proxy_request,
            fetch_url_text,
            webdav_request,
            read_sync_folder,
            write_sync_folder,
            read_local_pdf_bytes
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_validate_http_url() {
        assert!(validate_http_url("https://api.deepseek.com/v1").is_ok());
        assert!(validate_http_url("  http://localhost:11434/api  ").is_ok());
        assert!(validate_http_url("file:///etc/passwd").is_err());
        assert!(validate_http_url("ftp://example.com").is_err());
        assert!(validate_http_url("javascript:alert(1)").is_err());
        assert!(validate_http_url("   ").is_err());
    }

    #[test]
    fn test_validate_sync_file_name() {
        assert_eq!(validate_sync_file_name("gradpath-sync.json").unwrap(), "gradpath-sync.json");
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
        let temp_dir = std::env::temp_dir().join(format!(
            "gradpath_sync_test_{}",
            std::process::id()
        ));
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
    fn test_read_local_pdf_core_and_base64() {
        assert_eq!(encode_base64_std(b"Man"), "TWFu");
        assert_eq!(encode_base64_std(b"Ma"), "TWE=");
        assert_eq!(encode_base64_std(b"M"), "TQ==");

        let temp_dir = std::env::temp_dir().join(format!(
            "gradpath_pdf_test_{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&temp_dir);
        std::fs::create_dir_all(&temp_dir).unwrap();

        let txt_path = temp_dir.join("notes.txt");
        std::fs::write(&txt_path, b"not a pdf").unwrap();
        assert!(read_local_pdf_core(&txt_path.to_string_lossy()).is_err());

        let pdf_path = temp_dir.join("sample_2025.pdf");
        let sample_bytes = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n";
        std::fs::write(&pdf_path, sample_bytes).unwrap();

        let res = read_local_pdf_core(&pdf_path.to_string_lossy()).unwrap();
        assert_eq!(res.file_name, "sample_2025.pdf");
        assert_eq!(res.size_bytes, sample_bytes.len() as u64);
        assert_eq!(res.base64_data, encode_base64_std(sample_bytes));

        let _ = std::fs::remove_dir_all(&temp_dir);
    }
}
