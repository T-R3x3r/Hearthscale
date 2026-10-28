//! Free-space accounting for the data root. A full disk is a state, not a
//! crash: below the floor new turns and new assets are refused while
//! reads keep working, and a broken probe never refuses.

use std::path::Path;

/// The floor under which new turns are refused, and which no asset
/// crosses.
pub const STORAGE_FLOOR_BYTES: u64 = 500 * 1024 * 1024;

/// Bytes available to this user on the data root's volume; a probe error
/// reads as plenty, because refusing turns over a broken probe would be a
/// second failure on top of the first.
#[cfg(windows)]
pub fn free_bytes(path: &Path) -> u64 {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
    let wide: Vec<u16> = path.as_os_str().encode_wide().chain([0]).collect();
    let mut available = 0u64;
    // SAFETY: the path is a NUL-terminated wide string that outlives the
    // call, and the out pointers name locals or are null.
    let read = unsafe {
        GetDiskFreeSpaceExW(
            wide.as_ptr(),
            &mut available,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
        )
    };
    if read == 0 { u64::MAX } else { available }
}

#[cfg(unix)]
pub fn free_bytes(path: &Path) -> u64 {
    use std::os::unix::ffi::OsStrExt;
    let Ok(c_path) = std::ffi::CString::new(path.as_os_str().as_bytes()) else {
        return u64::MAX;
    };
    // SAFETY: the path is NUL-terminated and the stat buffer is a local.
    unsafe {
        let mut stat: libc::statvfs = std::mem::zeroed();
        if libc::statvfs(c_path.as_ptr(), &mut stat) != 0 {
            return u64::MAX;
        }
        stat.f_bavail as u64 * stat.f_frsize as u64
    }
}
