use std::{
    fs,
    io::{Read, Write},
};
use tauri::Manager;

const MAX_CREDENTIAL_BYTES: u64 = 128 * 1024;
const ERROR: &str = "本机凭据存储不可用，请检查应用配置目录权限后重试";

fn location(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    Ok(app
        .path()
        .app_config_dir()
        .map_err(|_| ERROR)?
        .join("credentials-v1.json"))
}

#[cfg(not(windows))]
fn protect(bytes: Vec<u8>, _encrypt: bool) -> Result<Vec<u8>, String> {
    Ok(bytes)
}

#[cfg(windows)]
fn protect(mut bytes: Vec<u8>, encrypt: bool) -> Result<Vec<u8>, String> {
    use std::{ffi::c_void, ptr::null_mut};
    #[repr(C)]
    struct Blob {
        length: u32,
        data: *mut u8,
    }
    type Transform = unsafe extern "system" fn(
        *mut Blob,
        *mut c_void,
        *mut Blob,
        *mut c_void,
        *mut c_void,
        u32,
        *mut Blob,
    ) -> i32;
    #[link(name = "crypt32")]
    extern "system" {
        fn CryptProtectData(
            input: *mut Blob,
            description: *mut c_void,
            entropy: *mut Blob,
            reserved: *mut c_void,
            prompt: *mut c_void,
            flags: u32,
            output: *mut Blob,
        ) -> i32;
        fn CryptUnprotectData(
            input: *mut Blob,
            description: *mut c_void,
            entropy: *mut Blob,
            reserved: *mut c_void,
            prompt: *mut c_void,
            flags: u32,
            output: *mut Blob,
        ) -> i32;
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn LocalFree(memory: *mut c_void) -> *mut c_void;
    }
    let operation: Transform = if encrypt {
        CryptProtectData
    } else {
        CryptUnprotectData
    };
    let mut input = Blob {
        length: u32::try_from(bytes.len()).map_err(|_| ERROR)?,
        data: bytes.as_mut_ptr(),
    };
    let mut output = Blob {
        length: 0,
        data: null_mut(),
    };
    // DPAPI allocates output with LocalAlloc and scopes the encryption to the current user.
    unsafe {
        let status = operation(
            &mut input,
            null_mut(),
            null_mut(),
            null_mut(),
            null_mut(),
            1,
            &mut output,
        );
        let result = if status == 0 || (output.length != 0 && output.data.is_null()) {
            Err(ERROR.into())
        } else if output.length == 0 {
            Ok(Vec::new())
        } else {
            Ok(std::slice::from_raw_parts(output.data, output.length as usize).to_vec())
        };
        if !output.data.is_null() {
            LocalFree(output.data.cast());
        }
        result
    }
}

fn read(path: &std::path::Path) -> Result<Option<String>, String> {
    let metadata = match fs::symlink_metadata(path) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(_) => return Err(ERROR.into()),
    };
    if !metadata.is_file() || metadata.len() > MAX_CREDENTIAL_BYTES {
        return Err(ERROR.into());
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if metadata.permissions().mode() & 0o077 != 0 {
            return Err(ERROR.into());
        }
    }
    let mut bytes = Vec::new();
    fs::File::open(path)
        .map_err(|_| ERROR)?
        .take(MAX_CREDENTIAL_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| ERROR)?;
    if bytes.len() as u64 > MAX_CREDENTIAL_BYTES {
        return Err(ERROR.into());
    }
    String::from_utf8(protect(bytes, false)?)
        .map(Some)
        .map_err(|_| ERROR.into())
}

fn write(path: &std::path::Path, payload: String) -> Result<(), String> {
    if payload.len() as u64 > MAX_CREDENTIAL_BYTES / 2 {
        return Err(ERROR.into());
    }
    let dir = path.parent().ok_or(ERROR)?;
    fs::create_dir_all(dir).map_err(|_| ERROR)?;
    let mut file = tempfile::NamedTempFile::new_in(dir).map_err(|_| ERROR)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        file.as_file()
            .set_permissions(fs::Permissions::from_mode(0o600))
            .map_err(|_| ERROR)?;
    }
    file.write_all(&protect(payload.into_bytes(), true)?)
        .map_err(|_| ERROR)?;
    file.as_file().sync_all().map_err(|_| ERROR)?;
    file.persist(path).map_err(|_| ERROR)?;
    Ok(())
}

#[tauri::command]
pub fn read_credentials(window: tauri::WebviewWindow, app: tauri::AppHandle) -> Result<Option<String>, String> {
    crate::desktop_widgets::require_main(window.label())?;
    read(&location(&app)?)
}

#[tauri::command]
pub fn write_credentials(window: tauri::WebviewWindow, app: tauri::AppHandle, payload: String) -> Result<(), String> {
    crate::desktop_widgets::require_main(window.label())?;
    write(&location(&app)?, payload)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn credentials_are_independent_and_replaceable() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("credentials");
        assert_eq!(read(&path).unwrap(), None);
        write(&path, "synthetic".into()).unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(
                fs::metadata(&path).unwrap().permissions().mode() & 0o777,
                0o600
            );
        }
        write(&path, "cleared".into()).unwrap();
        assert_eq!(read(&path).unwrap().as_deref(), Some("cleared"));
    }
}
