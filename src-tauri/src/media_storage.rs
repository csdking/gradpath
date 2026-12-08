use crate::export_file::{create_private_directory, read_file, write_export, MAX_EXPORT_BYTES};
use base64::{engine::general_purpose::STANDARD, Engine};
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::Manager;

const MEDIA_LIMIT: usize = 20 * 1024 * 1024;
const SNAPSHOT_NAME: &str = "rollback-snapshot.json";
static STORAGE_LOCK: Mutex<()> = Mutex::new(());

fn format(extension: &str) -> Option<&'static str> {
    match extension {
        "png" => Some("png"),
        "jpeg" | "jpg" => Some("jpeg"),
        "webp" => Some("webp"),
        _ => None,
    }
}

fn split_name(name: &str) -> Result<(&str, &str), String> {
    let (hash, extension) = name.split_once('.').ok_or("无效的媒体引用")?;
    if hash.len() != 64
        || !hash
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
        || format(extension).is_none()
    {
        return Err("无效的媒体引用".into());
    }
    Ok((hash, extension))
}

fn valid_dimensions(width: u32, height: u32) -> bool {
    width > 0
        && height > 0
        && width <= 16384
        && height <= 16384
        && u64::from(width) * u64::from(height) <= 64 * 1024 * 1024
}

fn valid_png(bytes: &[u8]) -> bool {
    let Some(mut rest) = bytes.strip_prefix(b"\x89PNG\r\n\x1a\n") else {
        return false;
    };
    let mut first = true;
    let mut has_data = false;
    while rest.len() >= 12 {
        let length = u32::from_be_bytes(rest[..4].try_into().unwrap()) as usize;
        if length > rest.len() - 12 {
            return false;
        }
        let kind = &rest[4..8];
        let data = &rest[8..8 + length];
        let end = 12 + length;
        let crc = u32::from_be_bytes(rest[end - 4..end].try_into().unwrap());
        if crc32fast::hash(&rest[4..end - 4]) != crc {
            return false;
        }
        if first {
            if kind != b"IHDR"
                || data.len() != 13
                || !valid_dimensions(
                    u32::from_be_bytes(data[..4].try_into().unwrap()),
                    u32::from_be_bytes(data[4..8].try_into().unwrap()),
                )
            {
                return false;
            }
            first = false;
        }
        if kind == b"IDAT" && !data.is_empty() {
            has_data = true;
        }
        if kind == b"IEND" {
            return length == 0 && rest.len() == end && has_data;
        }
        rest = &rest[end..];
    }
    false
}

fn valid_jpeg(bytes: &[u8]) -> bool {
    if !bytes.starts_with(b"\xff\xd8") || !bytes.ends_with(b"\xff\xd9") {
        return false;
    }
    let mut offset = 2;
    let mut has_frame = false;
    while offset + 4 <= bytes.len() {
        if bytes[offset] != 0xff {
            return false;
        }
        offset += 1;
        while bytes.get(offset) == Some(&0xff) {
            offset += 1;
        }
        let Some(header) = bytes.get(offset..offset + 3) else {
            return false;
        };
        let marker = header[0];
        let length = u16::from_be_bytes([header[1], header[2]]) as usize;
        if length < 2 || length >= bytes.len() - offset {
            return false;
        }
        if matches!(marker, 0xc0..=0xc3 | 0xc5..=0xc7 | 0xc9..=0xcb | 0xcd..=0xcf) {
            if length < 8 {
                return false;
            }
            let height = u16::from_be_bytes([bytes[offset + 4], bytes[offset + 5]]);
            let width = u16::from_be_bytes([bytes[offset + 6], bytes[offset + 7]]);
            has_frame = valid_dimensions(width.into(), height.into());
        }
        if marker == 0xda {
            return has_frame && length >= 6 && offset + length + 3 < bytes.len();
        }
        offset += 1 + length;
    }
    false
}

fn valid_webp(bytes: &[u8]) -> bool {
    if bytes.len() < 20
        || &bytes[..4] != b"RIFF"
        || &bytes[8..12] != b"WEBP"
        || u32::from_le_bytes(bytes[4..8].try_into().unwrap()) as usize != bytes.len() - 8
    {
        return false;
    }
    let mut rest = &bytes[12..];
    let mut has_image = false;
    while rest.len() >= 8 {
        let length = u32::from_le_bytes(rest[4..8].try_into().unwrap()) as usize;
        if length > rest.len() - 8 {
            return false;
        }
        let data = &rest[8..8 + length];
        match &rest[..4] {
            b"VP8X" => {
                if data.len() != 10 {
                    return false;
                }
                let dimension = |offset: usize| {
                    u32::from_le_bytes([data[offset], data[offset + 1], data[offset + 2], 0]) + 1
                };
                if !valid_dimensions(dimension(4), dimension(7)) {
                    return false;
                }
            }
            b"VP8 " if data.len() >= 10 && data[3..6] == [0x9d, 0x01, 0x2a] => {
                let width = u16::from_le_bytes(data[6..8].try_into().unwrap()) & 0x3fff;
                let height = u16::from_le_bytes(data[8..10].try_into().unwrap()) & 0x3fff;
                has_image = valid_dimensions(width.into(), height.into());
            }
            b"VP8L" if data.len() >= 5 && data[0] == 0x2f => {
                let size = u32::from_le_bytes(data[1..5].try_into().unwrap());
                has_image = valid_dimensions((size & 0x3fff) + 1, ((size >> 14) & 0x3fff) + 1);
            }
            _ => {}
        }
        let Some(next) = rest.get(8 + length + length % 2..) else {
            return false;
        };
        rest = next;
    }
    has_image && rest.is_empty()
}

fn image_valid(bytes: &[u8], mime: &str) -> bool {
    match mime {
        "png" => valid_png(bytes),
        "jpeg" => valid_jpeg(bytes),
        "webp" => valid_webp(bytes),
        _ => false,
    }
}

fn decode(data_url: &str) -> Result<(&'static str, Vec<u8>), String> {
    let (header, base64) = data_url.split_once(',').ok_or("无效的媒体数据")?;
    let extension = header
        .strip_prefix("data:image/")
        .and_then(|value| value.strip_suffix(";base64"))
        .and_then(format)
        .ok_or("不支持的媒体类型")?;
    if base64.len() > MEDIA_LIMIT.div_ceil(3) * 4 {
        return Err("图片超过 20 MiB".into());
    }
    let bytes = STANDARD.decode(base64).map_err(|_| "无效的媒体编码")?;
    if bytes.len() > MEDIA_LIMIT || !image_valid(&bytes, extension) {
        return Err("图片类型、内容或大小不符合要求".into());
    }
    Ok((extension, bytes))
}

fn read_media(dir: &Path, name: &str) -> Result<Option<String>, String> {
    let (hash, extension) = split_name(name)?;
    let mime = format(extension).unwrap();
    let bytes = read_file(&dir.join(name), MEDIA_LIMIT, true).map_err(|err| err.to_string())?;
    bytes
        .map(|bytes| {
            if format!("{:x}", Sha256::digest(&bytes)) != hash || !image_valid(&bytes, mime) {
                return Err("媒体内容与引用不一致".into());
            }
            Ok(format!(
                "data:image/{mime};base64,{}",
                STANDARD.encode(bytes)
            ))
        })
        .transpose()
}

fn write_media(dir: &Path, data_url: &str) -> Result<String, String> {
    let (mime, bytes) = decode(data_url)?;
    let extension = if mime == "jpeg" { "jpg" } else { mime };
    let name = format!("{:x}.{extension}", Sha256::digest(&bytes));
    if read_file(&dir.join(&name), MEDIA_LIMIT, true)
        .map_err(|err| err.to_string())?
        .as_ref()
        != Some(&bytes)
    {
        crate::export_file::write_storage_file(&dir.join(&name), &bytes)
            .map_err(|err| err.to_string())?;
    }
    Ok(name)
}

fn config_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|err| err.to_string())?;
    create_private_directory(&dir).map_err(|err| err.to_string())?;
    Ok(dir)
}

fn main_only(window: &tauri::Window) -> Result<(), String> {
    if window.label() != "main" {
        return Err("仅主窗口可以使用应用存储".into());
    }
    Ok(())
}

#[tauri::command]
pub async fn store_media(
    window: tauri::Window,
    app: tauri::AppHandle,
    data_url: String,
) -> Result<String, String> {
    main_only(&window)?;
    tauri::async_runtime::spawn_blocking(move || {
        let _lock = STORAGE_LOCK.lock().map_err(|err| err.to_string())?;
        let dir = config_dir(&app)?.join("media");
        create_private_directory(&dir).map_err(|err| err.to_string())?;
        write_media(&dir, &data_url)
    })
    .await
    .map_err(|err| err.to_string())?
}

#[tauri::command]
pub async fn load_media(
    window: tauri::Window,
    app: tauri::AppHandle,
    name: String,
) -> Result<Option<String>, String> {
    main_only(&window)?;
    tauri::async_runtime::spawn_blocking(move || {
        read_media(&config_dir(&app)?.join("media"), &name)
    })
    .await
    .map_err(|err| err.to_string())?
}

fn write_snapshot(path: &Path, payload: &str) -> Result<(), String> {
    if payload.len() > MAX_EXPORT_BYTES {
        return Err("回滚快照超过 100 MiB".into());
    }
    let value: serde_json::Value =
        serde_json::from_str(payload).map_err(|_| "回滚快照 JSON 无效")?;
    if !value.is_null() {
        let workspace = value
            .get("workspace")
            .and_then(serde_json::Value::as_object)
            .ok_or("回滚快照缺少工作区")?;
        for (section, field) in [
            ("aiConfig", "apiKey"),
            ("searchConfig", "apiKey"),
            ("syncConfig", "webdavPassword"),
        ] {
            if workspace
                .get(section)
                .and_then(|config| config.get(field))
                .is_some()
            {
                return Err("回滚快照包含本机凭据字段".into());
            }
        }
    }
    write_export(path, payload.as_bytes(), "json").map_err(|err| err.to_string())
}

#[tauri::command]
pub async fn hash_workspace_bytes(
    window: tauri::Window,
    request: tauri::ipc::Request<'_>,
) -> Result<String, String> {
    main_only(&window)?;
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("摘要数据无效".into());
    };
    if bytes.len() > MAX_EXPORT_BYTES {
        return Err("摘要数据超过 100 MiB".into());
    }
    let bytes = bytes.clone();
    tauri::async_runtime::spawn_blocking(move || format!("{:x}", Sha256::digest(bytes)))
        .await
        .map_err(|err| err.to_string())
}

#[tauri::command]
pub async fn read_rollback_snapshot(
    window: tauri::Window,
    app: tauri::AppHandle,
) -> Result<Option<String>, String> {
    main_only(&window)?;
    tauri::async_runtime::spawn_blocking(move || {
        read_file(
            &config_dir(&app)?.join(SNAPSHOT_NAME),
            MAX_EXPORT_BYTES,
            true,
        )
        .map_err(|err| err.to_string())?
        .map(|bytes| String::from_utf8(bytes).map_err(|err| err.to_string()))
        .transpose()
    })
    .await
    .map_err(|err| err.to_string())?
}

#[tauri::command]
pub async fn write_rollback_snapshot(
    window: tauri::Window,
    app: tauri::AppHandle,
    payload: String,
) -> Result<(), String> {
    main_only(&window)?;
    tauri::async_runtime::spawn_blocking(move || {
        let _lock = STORAGE_LOCK.lock().map_err(|err| err.to_string())?;
        write_snapshot(&config_dir(&app)?.join(SNAPSHOT_NAME), &payload)
    })
    .await
    .map_err(|err| err.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    const IMAGE: &str = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGM4IWfzHwAE9gIiSAgIYAAAAABJRU5ErkJggg==";

    #[test]
    fn round_trip_media_and_deduplicate() {
        let temp = tempfile::tempdir().unwrap();
        let name = write_media(temp.path(), IMAGE).unwrap();
        assert!(name.ends_with(".png"));
        assert_eq!(write_media(temp.path(), IMAGE).unwrap(), name);
        assert_eq!(std::fs::read_dir(temp.path()).unwrap().count(), 1);
        assert_eq!(
            read_media(temp.path(), &name).unwrap().as_deref(),
            Some(IMAGE)
        );
        assert!(write_media(temp.path(), &IMAGE.replace("png;", "jpeg;")).is_err());
        assert!(write_media(temp.path(), "data:image/png;base64,AA==").is_err());
        assert!(read_media(temp.path(), "missing.png").is_err());
        assert!(decode(&format!(
            "data:image/png;base64,{}",
            "A".repeat(MEDIA_LIMIT.div_ceil(3) * 4 + 4)
        ))
        .is_err());
    }

    #[test]
    fn round_trip_extended_webp_with_alpha_and_wide_canvas() {
        let dir = tempfile::tempdir().unwrap();
        let image = "data:image/webp;base64,UklGRnYAAABXRUJQVlA4WAoAAAAQAAAAXwAABwAAQUxQSBAAAAABB9DZiAgABOG/XUBE/1MPVlA4IEAAAACwAwCdASpgAAgAPpFGnkslo6KhpWgAsBIJZwDR6oB+AAAxq+F4AAD+694v/56ZrzB/k5//mCV+QblaYXiAAAAA";
        let name = write_media(dir.path(), image).unwrap();
        assert!(name.ends_with(".webp"));
        assert_eq!(
            read_media(dir.path(), &name).unwrap().as_deref(),
            Some(image)
        );
    }

    #[test]
    fn snapshot_write_preserves_previous_on_failure() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join(SNAPSHOT_NAME);
        let payload = "{\"savedAt\":\"test\",\"workspace\":{}}";
        write_snapshot(&path, payload).unwrap();
        assert!(write_snapshot(&path, "").is_err());
        assert!(write_snapshot(
            &path,
            "{\"workspace\":{\"aiConfig\":{\"apiKey\":\"synthetic\"}}}"
        )
        .is_err());
        assert_eq!(
            read_file(&path, MAX_EXPORT_BYTES, true).unwrap().unwrap(),
            payload.as_bytes()
        );
        write_snapshot(&path, "null").unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), b"null");
    }
}
