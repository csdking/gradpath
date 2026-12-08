use std::ffi::OsStr;
use std::io;
use std::path::{Component, Path};
use tauri::ipc::{InvokeBody, Request};
use tauri_plugin_dialog::DialogExt;

pub(crate) const MAX_EXPORT_BYTES: usize = 100 * 1024 * 1024;

fn invalid(message: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidInput, message)
}

fn extension(path: &Path) -> io::Result<&'static str> {
    let ext = path.extension().and_then(OsStr::to_str).unwrap_or("");
    if ext.eq_ignore_ascii_case("pdf") {
        Ok("pdf")
    } else if ext.eq_ignore_ascii_case("json") {
        Ok("json")
    } else if ext.eq_ignore_ascii_case("html") {
        Ok("html")
    } else {
        Err(invalid("导出文件必须使用 .pdf、.json 或 .html 扩展名"))
    }
}

pub(crate) fn read_file(path: &Path, limit: usize, private: bool) -> io::Result<Option<Vec<u8>>> {
    platform::read(path, limit, private)
}

#[cfg(windows)]
pub(crate) use platform::{sync_file_metadata, validate_directory};

pub(crate) fn create_private_directory(path: &Path) -> io::Result<()> {
    platform::private_directory(path)
}

pub(crate) fn write_storage_file(path: &Path, bytes: &[u8]) -> io::Result<()> {
    validate_size(bytes.len())?;
    write_storage_file_checked(path, bytes, || Ok(()))
}

pub(crate) fn write_storage_file_checked(
    path: &Path,
    bytes: &[u8],
    check: impl FnOnce() -> io::Result<()>,
) -> io::Result<()> {
    validate_size(bytes.len())?;
    if !path.is_absolute() || path.components().any(|part| part == Component::ParentDir) {
        return Err(invalid("请选择非空的绝对保存路径"));
    }
    platform::write(path, bytes, check)
}

fn validate_size(size: usize) -> io::Result<()> {
    if size == 0 || size > MAX_EXPORT_BYTES {
        return Err(invalid("导出文件必须非空且不超过 100 MiB"));
    }
    Ok(())
}

pub(crate) fn write_export(path: &Path, data: &[u8], expected_extension: &str) -> io::Result<()> {
    validate_size(data.len())?;
    if !path.is_absolute() || path.components().any(|part| part == Component::ParentDir) {
        return Err(invalid("请选择非空的绝对保存路径"));
    }
    if extension(path)? != expected_extension {
        return Err(invalid("保存文件的扩展名与导出类型不一致"));
    }
    platform::write(path, data, || Ok(()))
}

#[tauri::command]
pub async fn write_exported_file(
    window: tauri::Window,
    request: Request<'_>,
) -> Result<Option<String>, String> {
    if window.label() != "main" {
        return Err("仅主窗口可以导出文件".into());
    }
    let InvokeBody::Raw(payload) = request.body() else {
        return Err("无效的导出数据".into());
    };
    let mut parts = payload.splitn(2, |byte| *byte == 0);
    let name = parts.next().unwrap_or_default();
    let bytes = parts.next().ok_or("无效的导出数据")?;
    let name = std::str::from_utf8(name).map_err(|_| "无效的导出文件名")?;
    if name.is_empty()
        || name.len() > 1024
        || name.contains(['/', '\\'])
        || name.chars().any(char::is_control)
    {
        return Err("无效的导出文件名".into());
    }
    validate_size(bytes.len()).map_err(|err| err.to_string())?;
    let ext = extension(Path::new(name)).map_err(|err| err.to_string())?;
    let label = match ext {
        "pdf" => "PDF 试卷",
        "html" => "HTML 试卷",
        _ => "JSON 数据",
    };
    let dialog = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_title("保存导出文件")
        .set_file_name(name)
        .add_filter(label, &[ext]);

    // Keep the path inside this command. Only this dialog can authorize its write.
    let bytes = bytes.to_vec();
    tauri::async_runtime::spawn_blocking(move || {
        let Some(selection) = dialog.blocking_save_file() else {
            return Ok(None);
        };
        let path = selection.into_path().map_err(|_| "请选择本机文件路径")?;
        write_export(&path, &bytes, ext).map_err(|err| format!("无法保存导出文件：{err}"))?;
        Ok(path
            .file_name()
            .map(|name| name.to_string_lossy().into_owned()))
    })
    .await
    .map_err(|_| "保存任务异常结束")?
}

#[cfg(unix)]
mod platform {
    use super::*;
    use std::ffi::{CStr, CString};
    use std::fs::File;
    use std::io::{Read, Write};
    use std::mem::MaybeUninit;
    use std::os::fd::{AsRawFd, FromRawFd, RawFd};
    use std::os::unix::ffi::OsStrExt;
    use std::os::unix::fs::MetadataExt;

    fn c_name(name: &OsStr) -> io::Result<CString> {
        CString::new(name.as_bytes()).map_err(|_| invalid("无效的保存路径"))
    }

    fn open_at(dir: RawFd, name: &CStr, flags: libc::c_int) -> io::Result<File> {
        let fd = unsafe {
            libc::openat(
                dir,
                name.as_ptr(),
                flags | libc::O_CLOEXEC | libc::O_NOFOLLOW,
                0o600 as libc::c_int,
            )
        };
        if fd < 0 {
            return Err(io::Error::last_os_error());
        }
        // openat returned an owned descriptor.
        Ok(unsafe { File::from_raw_fd(fd) })
    }

    fn open_parent(parent: &Path) -> io::Result<File> {
        let mut dir = open_at(libc::AT_FDCWD, c"/", libc::O_RDONLY | libc::O_DIRECTORY)?;
        // Native macOS paths may use these standard spellings for /private directories.
        // Resolve only the fixed system aliases without following directory symlinks.
        #[cfg(target_os = "macos")]
        let path = ["/var", "/tmp", "/etc"]
            .iter()
            .find(|alias| parent.starts_with(alias))
            .map(|_| Path::new("/private").join(parent.strip_prefix("/").unwrap()));
        #[cfg(target_os = "macos")]
        let parent = path.as_deref().unwrap_or(parent);
        for part in parent.components() {
            if let Component::Normal(name) = part {
                dir = open_at(
                    dir.as_raw_fd(),
                    &c_name(name)?,
                    libc::O_RDONLY | libc::O_DIRECTORY,
                )?;
            }
        }
        Ok(dir)
    }

    pub fn private_directory(path: &Path) -> io::Result<()> {
        let parent = open_parent(path.parent().ok_or_else(|| invalid("无效目录"))?)?;
        let name = c_name(path.file_name().ok_or_else(|| invalid("无效目录"))?)?;
        let fd = parent.as_raw_fd();
        if unsafe { libc::mkdirat(fd, name.as_ptr(), 0o700) } != 0 {
            let error = io::Error::last_os_error();
            if error.kind() != io::ErrorKind::AlreadyExists {
                return Err(error);
            }
        }
        let dir = open_at(fd, &name, libc::O_RDONLY | libc::O_DIRECTORY)?;
        let meta = dir.metadata()?;
        if meta.uid() != unsafe { libc::geteuid() } || meta.mode() & 0o022 != 0 {
            return Err(invalid("应用存储目录权限不安全"));
        }
        if meta.mode() & 0o077 != 0 && unsafe { libc::fchmod(dir.as_raw_fd(), 0o700) } != 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(())
    }

    pub fn read(path: &Path, limit: usize, private: bool) -> io::Result<Option<Vec<u8>>> {
        let file = match (|| {
            let parent = open_parent(path.parent().ok_or_else(|| invalid("无效目录"))?)?;
            let name = c_name(path.file_name().ok_or_else(|| invalid("无效文件名"))?)?;
            open_at(parent.as_raw_fd(), &name, libc::O_RDONLY | libc::O_NONBLOCK)
        })() {
            Ok(file) => file,
            Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
            Err(error) => return Err(error),
        };
        let meta = file.metadata()?;
        if !meta.is_file()
            || meta.len() > limit as u64
            || (private
                && (meta.uid() != unsafe { libc::geteuid() }
                    || meta.mode() & 0o077 != 0
                    || meta.nlink() != 1))
        {
            return Err(invalid("文件类型、权限或大小不符合要求"));
        }
        let mut bytes = Vec::new();
        file.take(limit as u64 + 1).read_to_end(&mut bytes)?;
        if bytes.len() > limit {
            return Err(invalid("文件超过安全上限"));
        }
        Ok(Some(bytes))
    }

    fn existing_file(dir: RawFd, name: &CStr) -> io::Result<Option<(libc::dev_t, libc::ino_t)>> {
        let mut info = MaybeUninit::<libc::stat>::uninit();
        if unsafe {
            libc::fstatat(
                dir,
                name.as_ptr(),
                info.as_mut_ptr(),
                libc::AT_SYMLINK_NOFOLLOW,
            )
        } != 0
        {
            let error = io::Error::last_os_error();
            return if error.kind() == io::ErrorKind::NotFound {
                Ok(None)
            } else {
                Err(error)
            };
        }
        let info = unsafe { info.assume_init() };
        if info.st_mode & libc::S_IFMT != libc::S_IFREG {
            return Err(invalid("保存目标必须是普通文件，不能是符号链接"));
        }
        Ok(Some((info.st_dev, info.st_ino)))
    }

    struct Stage<'a> {
        parent: &'a File,
        name: CString,
        dir: Option<File>,
    }

    impl Drop for Stage<'_> {
        fn drop(&mut self) {
            unsafe {
                if let Some(dir) = &self.dir {
                    libc::unlinkat(dir.as_raw_fd(), c"payload".as_ptr(), 0);
                }
                libc::unlinkat(
                    self.parent.as_raw_fd(),
                    self.name.as_ptr(),
                    libc::AT_REMOVEDIR,
                );
            }
        }
    }

    pub fn write(
        path: &Path,
        data: &[u8],
        check: impl FnOnce() -> io::Result<()>,
    ) -> io::Result<()> {
        let parent_path = path.parent().ok_or_else(|| invalid("无效的保存目录"))?;
        let parent = open_parent(parent_path)?;
        let fd = parent.as_raw_fd();
        let name = c_name(
            path.file_name()
                .ok_or_else(|| invalid("无效的保存文件名"))?,
        )?;
        let original = existing_file(fd, &name)?;

        // Create a private staging directory on the destination filesystem, relative to its open handle.
        let temp = tempfile::Builder::new()
            .prefix(".gradpath-")
            .disable_cleanup(true)
            .make_in(".", |candidate| {
                let stage_name = c_name(candidate.file_name().unwrap())?;
                if unsafe { libc::mkdirat(fd, stage_name.as_ptr(), 0o700) } != 0 {
                    return Err(io::Error::last_os_error());
                }
                Ok(stage_name)
            })?;
        let (stage_name, _) = temp.into_parts();
        let mut stage = Stage {
            parent: &parent,
            name: stage_name,
            dir: None,
        };
        stage.dir = Some(open_at(
            fd,
            &stage.name,
            libc::O_RDONLY | libc::O_DIRECTORY,
        )?);
        let stage_dir = stage.dir.as_ref().unwrap();
        let stage_meta = stage_dir.metadata()?;
        if stage_meta.uid() != unsafe { libc::geteuid() } || stage_meta.mode() & 0o077 != 0 {
            return Err(invalid("导出临时目录已变化"));
        }
        let source = stage_dir.as_raw_fd();
        let mut file = open_at(
            source,
            c"payload",
            libc::O_WRONLY | libc::O_CREAT | libc::O_EXCL,
        )?;
        file.write_all(data)?;
        file.sync_all()?;

        let pinned = parent.metadata()?;
        let current = open_parent(parent_path)?.metadata()?;
        if (pinned.dev(), pinned.ino()) != (current.dev(), current.ino())
            || existing_file(fd, &name)? != original
        {
            return Err(invalid("导出期间保存位置已变化，请重新选择"));
        }

        // Publish without following the destination entry. New files also
        // require an exclusive operation so a late arrival is never replaced.
        check()?;
        if original.is_none() {
            return publish_new_file(source, fd, &name);
        }
        if unsafe { libc::renameat(source, c"payload".as_ptr(), fd, name.as_ptr()) } != 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(())
    }

    fn publish_new_file(source: RawFd, target: RawFd, name: &CStr) -> io::Result<()> {
        #[cfg(target_os = "macos")]
        {
            // Exclusive rename works on volumes that support it without hard links.
            if unsafe {
                libc::renameatx_np(
                    source,
                    c"payload".as_ptr(),
                    target,
                    name.as_ptr(),
                    libc::RENAME_EXCL,
                )
            } == 0
            {
                return Ok(());
            }
            let error = io::Error::last_os_error();
            if !matches!(error.raw_os_error(), Some(libc::ENOTSUP | libc::EINVAL)) {
                return Err(error);
            }
        }
        if unsafe { libc::linkat(source, c"payload".as_ptr(), target, name.as_ptr(), 0) } != 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(())
    }
}

#[cfg(any(windows, test))]
mod windows_rename {
    use super::{invalid, io};
    use std::ffi::c_void;
    use std::mem::{offset_of, size_of};

    #[repr(C)]
    struct RenameInfo {
        replace_existing: u32,
        root_directory: *mut c_void,
        file_name_length: u32,
        file_name: [u16; 1],
    }

    fn lengths(name_units: usize) -> Option<(u32, u32)> {
        let name_bytes = name_units.checked_mul(size_of::<u16>())?;
        let buffer_bytes = offset_of!(RenameInfo, file_name)
            .checked_add(name_bytes)?
            .checked_add(size_of::<u16>())?
            .max(size_of::<RenameInfo>());
        Some((
            u32::try_from(name_bytes).ok()?,
            u32::try_from(buffer_bytes).ok()?,
        ))
    }

    pub(super) fn with_info(
        terminated_name: &[u16],
        overwrite: bool,
        use_info: impl FnOnce(*const c_void, u32) -> io::Result<()>,
    ) -> io::Result<()> {
        let Some((0, name)) = terminated_name.split_last() else {
            return Err(invalid("保存路径缺少终止符"));
        };
        let (name_bytes, buffer_bytes) =
            lengths(name.len()).ok_or_else(|| invalid("保存路径过长"))?;
        // A pointer-sized element supplies the alignment required by FILE_RENAME_INFO.
        let words = (buffer_bytes as usize).div_ceil(size_of::<usize>());
        let mut buffer = Vec::<usize>::new();
        buffer
            .try_reserve_exact(words)
            .map_err(|_| invalid("无法分配保存路径缓冲区"))?;
        buffer.resize(words, 0);
        let base = buffer.as_mut_ptr().cast::<u8>();
        let info = base.cast::<RenameInfo>();
        unsafe {
            (*info).replace_existing = u32::from(overwrite);
            (*info).root_directory = std::ptr::null_mut();
            (*info).file_name_length = name_bytes;
            std::ptr::copy_nonoverlapping(
                terminated_name.as_ptr(),
                base.add(offset_of!(RenameInfo, file_name)).cast::<u16>(),
                terminated_name.len(),
            );
        }
        use_info(base.cast(), buffer_bytes)
    }

    #[cfg(test)]
    mod tests {
        use super::*;
        use std::mem::align_of;

        #[test]
        fn rename_info_matches_native_pointer_width_and_includes_terminator() {
            let pointer_bytes = size_of::<usize>();
            assert_eq!(align_of::<RenameInfo>(), pointer_bytes);
            assert_eq!(offset_of!(RenameInfo, replace_existing), 0);
            assert_eq!(offset_of!(RenameInfo, root_directory), pointer_bytes);
            assert_eq!(offset_of!(RenameInfo, file_name_length), 2 * pointer_bytes);
            let name_offset = 2 * pointer_bytes + size_of::<u32>();
            assert_eq!(offset_of!(RenameInfo, file_name), name_offset);
            assert_eq!(
                size_of::<RenameInfo>(),
                (name_offset + size_of::<u16>()).next_multiple_of(pointer_bytes)
            );

            let name: Vec<_> = r"C:\导出\卷📝.json".encode_utf16().chain([0]).collect();
            for overwrite in [false, true] {
                with_info(&name, overwrite, |base, buffer_bytes| {
                    assert!(base.cast::<RenameInfo>().is_aligned());
                    assert_eq!(
                        buffer_bytes as usize,
                        name_offset + name.len() * size_of::<u16>()
                    );
                    let info = unsafe { &*base.cast::<RenameInfo>() };
                    assert_eq!(info.replace_existing, u32::from(overwrite));
                    assert!(info.root_directory.is_null());
                    assert_eq!(
                        info.file_name_length as usize,
                        (name.len() - 1) * size_of::<u16>()
                    );
                    let copied = unsafe {
                        std::slice::from_raw_parts(
                            base.cast::<u8>().add(name_offset).cast::<u16>(),
                            name.len(),
                        )
                    };
                    assert_eq!(copied, name);
                    assert_eq!(copied.last(), Some(&0));
                    Ok(())
                })
                .unwrap();
            }
        }

        #[test]
        fn rename_lengths_check_header_minimum_and_overflow() {
            assert_eq!(lengths(0), Some((0, size_of::<RenameInfo>() as u32)));
            assert_eq!(lengths(1), Some((2, size_of::<RenameInfo>() as u32)));
            assert_eq!(lengths(usize::MAX), None);

            let max_buffer = u32::MAX as usize;
            let max_units = (max_buffer - offset_of!(RenameInfo, file_name) - size_of::<u16>())
                / size_of::<u16>();
            let (name_bytes, buffer_bytes) = lengths(max_units).unwrap();
            assert_eq!(name_bytes as usize, max_units * size_of::<u16>());
            assert_eq!(buffer_bytes, u32::MAX - 1);
            assert_eq!(lengths(max_units + 1), None);
            assert_eq!(lengths(max_buffer / size_of::<u16>() + 1), None);
            assert!(with_info(&[b'x' as u16], false, |_, _| unreachable!()).is_err());
        }
    }
}

#[cfg(any(windows, test))]
#[repr(C)]
#[derive(Default)]
struct FileAttributeTagInfo {
    attributes: u32,
    tag: u32,
}

#[cfg(any(windows, test))]
impl FileAttributeTagInfo {
    fn allowed(&self) -> bool {
        const REPARSE_POINT: u32 = 0x400;
        self.attributes & REPARSE_POINT == 0 || (self.tag & 0xFFFF_0FFF) == 0x9000_001A
    }
}

#[cfg(windows)]
mod platform {
    use super::*;
    use std::ffi::c_void;
    use std::fs::{self, File, OpenOptions};
    use std::io::{Read, Write};
    use std::os::windows::{
        ffi::OsStrExt,
        fs::{MetadataExt, OpenOptionsExt},
        io::AsRawHandle,
    };
    use std::path::Prefix;

    const BACKUP_SEMANTICS: u32 = 0x02000000;
    const OPEN_REPARSE_POINT: u32 = 0x00200000;
    const FILE_READ_ATTRIBUTES: u32 = 0x80;
    const SHARE_READ: u32 = 0x1;
    const SHARE_WRITE: u32 = 0x2;
    const SHARE_DELETE: u32 = 0x4;

    const GENERIC_WRITE: u32 = 0x4000_0000;
    const DELETE_ACCESS: u32 = 0x0001_0000;
    const FILE_RENAME_INFO_CLASS: u32 = 3;
    const FILE_DISPOSITION_INFO_CLASS: u32 = 4;
    const FILE_ATTRIBUTE_TAG_INFO_CLASS: u32 = 9;

    #[link(name = "kernel32")]
    extern "system" {
        fn SetFileInformationByHandle(
            file: *mut c_void,
            class: u32,
            info: *const c_void,
            size: u32,
        ) -> i32;
        fn GetFileInformationByHandleEx(
            file: *mut c_void,
            class: u32,
            info: *mut c_void,
            size: u32,
        ) -> i32;
    }

    struct Stage {
        file: File,
        committed: bool,
    }

    impl Stage {
        fn commit(&mut self, path: &Path, overwrite: bool) -> io::Result<()> {
            let mut name: Vec<u16> = path.as_os_str().encode_wide().collect();
            name.push(0u16);
            // Use an open source handle so a staged pathname can never be substituted.
            // The target's absolute ancestors remain open without delete sharing.
            windows_rename::with_info(&name, overwrite, |info, buffer_bytes| {
                let result = unsafe {
                    SetFileInformationByHandle(
                        self.file.as_raw_handle(),
                        FILE_RENAME_INFO_CLASS,
                        info,
                        buffer_bytes,
                    )
                };
                if result == 0 {
                    return Err(io::Error::last_os_error());
                }
                Ok(())
            })?;
            self.committed = true;
            Ok(())
        }
    }

    impl Drop for Stage {
        fn drop(&mut self) {
            if !self.committed {
                // FILE_DISPOSITION_INFO contains a single BOOLEAN. Removal takes effect on close.
                let delete_file = 1_u8;
                unsafe {
                    SetFileInformationByHandle(
                        self.file.as_raw_handle(),
                        FILE_DISPOSITION_INFO_CLASS,
                        (&delete_file as *const u8).cast(),
                        1,
                    );
                }
            }
        }
    }

    fn validate_windows_path(path: &Path) -> io::Result<()> {
        if !path.is_absolute()
            || path.components().any(|part| part == Component::ParentDir)
            || !matches!(path.components().next(), Some(Component::Prefix(prefix))
            if matches!(prefix.kind(), Prefix::Disk(_) | Prefix::VerbatimDisk(_) | Prefix::UNC(..) | Prefix::VerbatimUNC(..)))
        {
            return Err(invalid("请选择普通文件系统中的保存路径"));
        }
        for part in path.components() {
            if let Component::Normal(name) = part {
                let name = name.to_string_lossy();
                if name.ends_with(['.', ' '])
                    || name.contains([':', '\\', '/'])
                    || name.chars().any(char::is_control)
                {
                    return Err(invalid("保存路径含有无效字符"));
                }
                let stem = name
                    .split('.')
                    .next()
                    .unwrap_or("")
                    .trim_end()
                    .to_ascii_uppercase();
                if matches!(
                    stem.as_str(),
                    "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$"
                ) || ["COM", "LPT"].iter().any(|prefix| {
                    stem.strip_prefix(prefix).is_some_and(|number| {
                        matches!(
                            number,
                            "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "¹" | "²" | "³"
                        )
                    })
                }) {
                    return Err(invalid("保存路径不能使用设备名称"));
                }
            }
        }
        Ok(())
    }

    #[cfg(test)]
    #[test]
    fn windows_paths_allow_normal_names_and_reject_devices_streams_and_aliases() {
        for allowed in [
            r"C:\导出\试卷.PDF",
            r"C:\export\company.json",
            r"\\server\share\题库.json",
            r"\\?\C:\export\备份.json",
            r"\\?\UNC\server\share\school.json",
        ] {
            assert!(
                validate_windows_path(Path::new(allowed)).is_ok(),
                "{allowed}"
            );
        }
        for rejected in [
            r"\\.\C:\export\paper.pdf",
            r"C:\export\answer:stream.json",
            r"C:\export.\answer.json",
            r"C:\export \answer.json",
            r"C:\export\answer.json.",
            r"C:\export\NuL.json",
            r"C:\export\CoM¹.pdf",
            r"C:\export\lpt9.pdf",
            r"C:\export\AUX\answer.json",
            "C:\\export\\bad\nname.json",
        ] {
            assert!(
                validate_windows_path(Path::new(rejected)).is_err(),
                "{rejected}"
            );
        }
    }

    fn open_metadata(path: &Path, sharing: u32) -> io::Result<File> {
        OpenOptions::new()
            .access_mode(FILE_READ_ATTRIBUTES)
            .share_mode(sharing)
            .custom_flags(BACKUP_SEMANTICS | OPEN_REPARSE_POINT)
            .open(path)
    }

    fn checked_metadata(file: &File, directory: bool) -> io::Result<fs::Metadata> {
        let mut tag = FileAttributeTagInfo::default();
        let result = unsafe {
            GetFileInformationByHandleEx(
                file.as_raw_handle(),
                FILE_ATTRIBUTE_TAG_INFO_CLASS,
                (&mut tag as *mut FileAttributeTagInfo).cast(),
                std::mem::size_of::<FileAttributeTagInfo>() as u32,
            )
        };
        if result == 0 {
            return Err(io::Error::last_os_error());
        }
        if !tag.allowed() {
            return Err(invalid("保存路径包含非云文件重解析点"));
        }
        let metadata = file.metadata()?;
        if !(if directory {
            metadata.is_dir()
        } else {
            metadata.is_file()
        }) {
            return Err(invalid("保存路径的文件类型不符合要求"));
        }
        Ok(metadata)
    }

    fn existing_file(path: &Path) -> io::Result<Option<fs::Metadata>> {
        match open_metadata(path, SHARE_READ | SHARE_WRITE | SHARE_DELETE) {
            Ok(file) => checked_metadata(&file, false).map(Some),
            Err(err) if err.kind() == io::ErrorKind::NotFound => Ok(None),
            Err(err) => Err(err),
        }
    }

    fn pin_parents(path: &Path) -> io::Result<Vec<fs::File>> {
        validate_windows_path(path)?;
        let parent = path.parent().ok_or_else(|| invalid("无效的保存目录"))?;
        let parents: Vec<_> = parent.ancestors().filter(|dir| dir.has_root()).collect();
        let mut pinned = Vec::new();
        for dir in parents.into_iter().rev() {
            // Pin each directory against replacement while allowing ordinary readers and writers.
            let handle = open_metadata(dir, SHARE_READ | SHARE_WRITE)?;
            checked_metadata(&handle, true)?;
            pinned.push(handle);
        }
        Ok(pinned)
    }

    pub(crate) fn validate_directory(path: &Path) -> io::Result<()> {
        pin_parents(&path.join("storage")).map(drop)
    }

    pub(crate) fn sync_file_metadata(path: &Path) -> io::Result<Option<fs::Metadata>> {
        let _parents = pin_parents(path)?;
        existing_file(path)
    }

    pub fn private_directory(path: &Path) -> io::Result<()> {
        let _parents = pin_parents(path)?;
        match fs::create_dir(path) {
            Ok(()) => {}
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => {}
            Err(error) => return Err(error),
        }
        validate_directory(path)
    }

    pub fn read(path: &Path, limit: usize, _private: bool) -> io::Result<Option<Vec<u8>>> {
        let _parents = match pin_parents(path) {
            Ok(parents) => parents,
            Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
            Err(error) => return Err(error),
        };
        let probe = match open_metadata(path, SHARE_READ) {
            Ok(file) => file,
            Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
            Err(error) => return Err(error),
        };
        if checked_metadata(&probe, false)?.len() > limit as u64 {
            return Err(invalid("文件类型或大小不符合要求"));
        }
        // Keep both the ancestors and leaf pinned while reopening normally, so
        // the cloud provider can supply the file's data on the read handle.
        let file = OpenOptions::new()
            .read(true)
            .share_mode(SHARE_READ | SHARE_WRITE)
            .open(path)?;
        if checked_metadata(&file, false)?.len() > limit as u64 {
            return Err(invalid("文件超过安全上限"));
        }
        let mut bytes = Vec::new();
        file.take(limit as u64 + 1).read_to_end(&mut bytes)?;
        if bytes.len() > limit {
            return Err(invalid("文件超过安全上限"));
        }
        Ok(Some(bytes))
    }

    pub fn write(
        path: &Path,
        data: &[u8],
        check: impl FnOnce() -> io::Result<()>,
    ) -> io::Result<()> {
        let _parents = pin_parents(path)?;
        let parent = path.parent().ok_or_else(|| invalid("无效的保存目录"))?;
        let original = existing_file(path)?;
        let temp = tempfile::Builder::new()
            .prefix(".gradpath-")
            .disable_cleanup(true)
            .make_in(parent, |candidate| {
                OpenOptions::new()
                    .access_mode(GENERIC_WRITE | DELETE_ACCESS)
                    .share_mode(SHARE_READ)
                    .create_new(true)
                    .open(candidate)
            })?;
        let (file, _) = temp.into_parts();
        let mut stage = Stage {
            file,
            committed: false,
        };
        stage.file.write_all(data)?;
        stage.file.sync_all()?;
        let signature = |metadata: &fs::Metadata| {
            (
                metadata.creation_time(),
                metadata.last_write_time(),
                metadata.file_size(),
            )
        };
        check()?;
        if existing_file(path)?.as_ref().map(signature) != original.as_ref().map(signature) {
            return Err(invalid("导出期间保存位置已变化，请重新选择"));
        }
        stage.commit(path, original.is_some())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn windows_attribute_tag_layout_and_cloud_allowlist() {
        use std::mem::{align_of, offset_of, size_of};
        assert_eq!(size_of::<FileAttributeTagInfo>(), 8);
        assert_eq!(align_of::<FileAttributeTagInfo>(), 4);
        assert_eq!(offset_of!(FileAttributeTagInfo, tag), 4);
        assert!(FileAttributeTagInfo::default().allowed());
        for variant in 0..16 {
            assert!(FileAttributeTagInfo {
                attributes: 0x410,
                tag: 0x9000_001A | variant << 12
            }
            .allowed());
        }
        for tag in [
            0,
            0xA000_0003,
            0xA000_000C,
            0x8000_001B,
            0x9001_001A,
            0x9000_101B,
        ] {
            assert!(
                !FileAttributeTagInfo {
                    attributes: 0x400,
                    tag
                }
                .allowed(),
                "{tag:#x}"
            );
        }
    }

    #[test]
    fn exports_pdf_json_and_html_and_replaces_existing_regular_file() {
        let dir = tempfile::tempdir().unwrap();
        for (filename, ext) in [
            ("test.PdF", "pdf"),
            ("test.JSON", "json"),
            ("test.HTML", "html"),
        ] {
            let path = dir.path().join(filename);
            write_export(&path, b"first", ext).unwrap();
            assert_eq!(fs::read(&path).unwrap(), b"first");
            assert!(write_export(&path, b"", ext).is_err());
            assert_eq!(fs::read(&path).unwrap(), b"first");
            write_export(&path, b"second", ext).unwrap();
            assert_eq!(fs::read(&path).unwrap(), b"second");
        }
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 3);
    }

    #[test]
    fn rejects_invalid_paths_extensions_sizes_and_non_files() {
        let dir = tempfile::tempdir().unwrap();
        for name in ["test.exe", "test.sh", "test", "test.json"] {
            assert!(write_export(&dir.path().join(name), b"test", "pdf").is_err());
        }
        for path in [Path::new(""), Path::new("relative.json")] {
            assert!(write_export(path, b"test", "json").is_err());
        }
        let directory = dir.path().join("directory.json");
        fs::create_dir(&directory).unwrap();
        assert!(write_export(&directory, b"test", "json").is_err());
        assert!(validate_size(MAX_EXPORT_BYTES).is_ok());
        assert!(validate_size(MAX_EXPORT_BYTES + 1).is_err());
    }

    #[cfg(unix)]
    #[test]
    fn rejects_file_and_parent_symlinks_and_does_not_modify_targets() {
        use std::os::unix::fs::symlink;
        let dir = tempfile::tempdir().unwrap();
        let real = dir.path().join("real");
        fs::create_dir(&real).unwrap();
        let target = real.join("existing.json");
        fs::write(&target, b"original").unwrap();

        let link = dir.path().join("file.json");
        symlink(&target, &link).unwrap();
        assert!(write_export(&link, b"new", "json").is_err());
        let dangling = dir.path().join("dangling.pdf");
        symlink(real.join("missing.pdf"), &dangling).unwrap();
        assert!(write_export(&dangling, b"new", "pdf").is_err());
        assert!(!real.join("missing.pdf").exists());

        let parent_link = dir.path().join("parent");
        symlink(&real, &parent_link).unwrap();
        assert!(write_export(&parent_link.join("existing.json"), b"new", "json").is_err());
        assert_eq!(fs::read(target).unwrap(), b"original");
        assert!(fs::symlink_metadata(link).unwrap().is_symlink());
    }
}
