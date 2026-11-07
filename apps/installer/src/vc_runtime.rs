//! Microsoft's Visual C++ runtime, which the Server's runtimes load from
//! System32: whether this computer holds the whole of it, and Microsoft's
//! redistributable downloaded, its signature checked and run elevated
//! where it does not.

use std::ffi::c_void;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

use windows_sys::Win32::Foundation::{CloseHandle, GetLastError, ERROR_CANCELLED, HANDLE};
use windows_sys::Win32::Security::{
    GetTokenInformation, TokenElevation, TokenElevationType, TokenElevationTypeDefault,
    TOKEN_ELEVATION, TOKEN_ELEVATION_TYPE, TOKEN_INFORMATION_CLASS, TOKEN_QUERY,
};
use windows_sys::Win32::System::SystemInformation::{
    GetSystemDirectoryW, IMAGE_FILE_MACHINE_ARM64,
};
use windows_sys::Win32::System::Threading::{
    GetCurrentProcess, GetExitCodeProcess, IsWow64Process2, OpenProcessToken, WaitForSingleObject,
    INFINITE,
};
use windows_sys::Win32::UI::Shell::{
    ShellExecuteExW, SEE_MASK_FLAG_NO_UI, SEE_MASK_NOASYNC, SEE_MASK_NOCLOSEPROCESS,
    SHELLEXECUTEINFOW,
};
use windows_sys::Win32::UI::WindowsAndMessaging::SW_HIDE;
use winreg::enums::HKEY_LOCAL_MACHINE;
use winreg::RegKey;

use crate::setup::{again, never, Fail};

/// The architecture of the programs the package installs, which is this
/// program's own: the redistributable and its registry key follow it.
pub const ARCH: &str = if cfg!(target_arch = "aarch64") {
    "arm64"
} else {
    "x64"
};

/// The runtime's libraries, which llama.cpp, stable-diffusion.cpp and
/// whisper.cpp link.
pub const LIBRARIES: &[&str] = &[
    "msvcp140.dll",
    "msvcp140_1.dll",
    "msvcp140_2.dll",
    "msvcp140_atomic_wait.dll",
    "msvcp140_codecvt_ids.dll",
    "vcruntime140.dll",
    "vcruntime140_1.dll",
    "vcomp140.dll",
    "concrt140.dll",
];

/// What a library file holds, by the machine type its PE header names.
#[derive(Clone, Copy, PartialEq)]
pub enum LibraryState {
    X64,
    X86,
    Arm64,
    /// Present, but no PE image of a known machine.
    Damaged,
    Missing,
}

impl LibraryState {
    pub fn word(self) -> &'static str {
        match self {
            LibraryState::X64 => "64-bit",
            LibraryState::X86 => "32-bit",
            LibraryState::Arm64 => "arm64",
            LibraryState::Damaged => "damaged",
            LibraryState::Missing => "missing",
        }
    }
}

impl serde::Serialize for LibraryState {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(self.word())
    }
}

/// The machine Windows runs on, whose type every library of the runtime
/// carries: on an Arm computer the x64 program runs emulated, and the x64
/// redistributable puts Arm64X libraries, whose header names Arm64, in
/// System32.
pub fn native() -> LibraryState {
    let (mut process, mut native) = (0u16, 0u16);
    let read = unsafe { IsWow64Process2(GetCurrentProcess(), &mut process, &mut native) };
    if read != 0 && native == IMAGE_FILE_MACHINE_ARM64 {
        LibraryState::Arm64
    } else {
        LibraryState::X64
    }
}

pub fn state(file: &Path) -> LibraryState {
    let mut source = match File::open(file) {
        Ok(source) => source,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return LibraryState::Missing,
        Err(_) => return LibraryState::Damaged,
    };
    let mut machine = || -> std::io::Result<u16> {
        let mut dos = [0u8; 64];
        source.read_exact(&mut dos)?;
        if &dos[..2] != b"MZ" {
            return Ok(0);
        }
        let header = u32::from_le_bytes([dos[60], dos[61], dos[62], dos[63]]);
        source.seek(SeekFrom::Start(header.into()))?;
        let mut pe = [0u8; 6];
        source.read_exact(&mut pe)?;
        if &pe[..4] != b"PE\0\0" {
            return Ok(0);
        }
        Ok(u16::from_le_bytes([pe[4], pe[5]]))
    };
    match machine() {
        Ok(0x8664) => LibraryState::X64,
        Ok(0x014c) => LibraryState::X86,
        Ok(0xaa64) => LibraryState::Arm64,
        _ => LibraryState::Damaged,
    }
}

pub fn system32() -> PathBuf {
    let mut buffer = [0u16; 260];
    let length = unsafe { GetSystemDirectoryW(buffer.as_mut_ptr(), buffer.len() as u32) };
    PathBuf::from(String::from_utf16_lossy(&buffer[..length as usize]))
}

/// The version the registered runtime records, such as `v14.51.36247.00`,
/// where Windows records one as installed.
pub fn registered() -> Option<String> {
    let key = RegKey::predef(HKEY_LOCAL_MACHINE)
        .open_subkey(format!(
            r"SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\{ARCH}"
        ))
        .ok()?;
    (key.get_value::<u32, _>("Installed").ok()? == 1)
        .then(|| key.get_value::<String, _>("Version").ok())
        .flatten()
}

/// What keeps the runtime from being whole here, in words, or nothing:
/// a library missing from System32 or of another machine type, or no
/// runtime registered with Windows.
pub fn missing() -> Option<String> {
    let folder = system32();
    let machine = native();
    for name in LIBRARIES {
        match state(&folder.join(name)) {
            found if found == machine => {}
            // This one holds x64's exception handling, which an Arm program does
            // not use, so the redistributable leaves it x64 on an Arm computer.
            LibraryState::X64
                if machine == LibraryState::Arm64 && *name == "vcruntime140_1.dll" => {}
            LibraryState::Missing => return Some(format!("{name} is missing from System32")),
            found => {
                return Some(format!(
                    "System32's {name} is {}, not {}",
                    found.word(),
                    machine.word()
                ))
            }
        }
    }
    match registered() {
        Some(_) => None,
        None => Some("Windows has no Visual C++ runtime registered".to_string()),
    }
}

/// Microsoft's newest Visual C++ 2015-2022 redistributable.
fn source() -> String {
    format!("https://aka.ms/vc14/vc_redist.{ARCH}.exe")
}

/// The words a step shows while the runtime is fetched and installed.
pub const NAME: &str = "Visual C++ runtime";

/// The sentence for a runtime whose files Windows replaces only when it
/// restarts.
pub const RESTART: &str =
    "Restart this computer to finish installing Microsoft's Visual C++ runtime, then run Setup again.";

/// Downloads Microsoft's redistributable, checks that Microsoft signed it,
/// and runs it elevated with the window as the owner of Windows' request
/// for permission: a repair where a runtime is registered, else an
/// install. `progress` follows the download, then reports it whole while
/// the redistributable runs. Answers whether Windows replaces some of the
/// runtime's files only when it restarts.
pub fn install(window: isize, mut progress: impl FnMut(u64, u64)) -> Result<bool, Fail> {
    let folder = std::env::temp_dir().join("Hearthscale Setup");
    std::fs::create_dir_all(&folder)
        .map_err(|e| never(format!("{} cannot be written to. {e}", folder.display())))?;
    let file = folder.join(format!("vc_redist.{ARCH}.exe"));
    crate::net::download(&source(), &file, &mut progress).map_err(|e| {
        again(format!(
            "Microsoft's Visual C++ runtime could not be downloaded. {e}"
        ))
    })?;
    let ran = crate::signature::microsoft(&file)
        .map_err(|e| {
            again(format!(
                "The download of Microsoft's Visual C++ runtime was deleted because {e}."
            ))
        })
        .and_then(|held| {
            let bytes = held.metadata().map_or(0, |m| m.len());
            progress(bytes, bytes);
            let action = if registered().is_some() {
                "/repair"
            } else {
                "/install"
            };
            run_elevated(window, &file, &format!("{action} /quiet /norestart"))
        });
    let _ = std::fs::remove_file(&file);
    let code = ran?;
    match (code, missing()) {
        (0 | 1638, None) => Ok(false),
        (3010, None) => Ok(true),
        (3010, Some(_)) => Err(never(RESTART.to_string())),
        (1618, _) => Err(again(
            "Another installation is running on this computer. Wait for it to finish, then press Retry."
                .to_string(),
        )),
        (1638, Some(problem)) => Err(again(format!(
            "A newer Microsoft Visual C++ runtime is on this computer, but {problem}. Repair \"Microsoft Visual C++ 2015-2022 Redistributable ({ARCH})\" in Settings > Apps > Installed apps, then press Retry."
        ))),
        (0, Some(problem)) => Err(never(format!(
            "Microsoft's Visual C++ runtime was installed, but {problem}."
        ))),
        (1223, _) => Err(refused()),
        (code, _) => Err(again(format!(
            "Microsoft's Visual C++ runtime did not install: its installer ended with code {code}."
        ))),
    }
}

/// The failure of a request for permission that was refused or that this
/// account cannot answer.
fn refused() -> Fail {
    again(
        if standard_user() {
            "Hearthscale needs Microsoft's Visual C++ runtime, and only an administrator of this computer can install it. Ask an administrator to allow it when Windows asks, then press Retry."
        } else {
            "Hearthscale needs Microsoft's Visual C++ runtime. Windows asked for permission to install it, and it was refused. Press Retry, then allow it."
        }
        .to_string(),
    )
}

/// A fact of this process's token, of the plain data type its class names.
fn token<T: Copy>(class: TOKEN_INFORMATION_CLASS) -> Option<T> {
    unsafe {
        let mut token: HANDLE = std::ptr::null_mut();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) == 0 {
            return None;
        }
        // SAFETY: the classes asked for answer plain data, of which zero
        // is a valid value.
        let mut fact: T = std::mem::zeroed();
        let mut length = 0u32;
        let read = GetTokenInformation(
            token,
            class,
            &mut fact as *mut T as *mut c_void,
            size_of::<T>() as u32,
            &mut length,
        );
        CloseHandle(token);
        (read != 0).then_some(fact)
    }
}

/// Whether Setup runs with an administrator's token.
pub fn elevated() -> bool {
    token::<TOKEN_ELEVATION>(TokenElevation).is_some_and(|e| e.TokenIsElevated != 0)
}

/// Whether this account is no administrator: its token is not elevated,
/// and it holds no administrator's token to elevate to.
fn standard_user() -> bool {
    !elevated()
        && token::<TOKEN_ELEVATION_TYPE>(TokenElevationType) == Some(TokenElevationTypeDefault)
}

fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain(Some(0)).collect()
}

/// Runs a program elevated, which makes Windows ask the person for
/// permission over the window, and answers its exit code once it ends.
fn run_elevated(window: isize, file: &Path, arguments: &str) -> Result<u32, Fail> {
    let verb = wide("runas");
    let program = wide(&file.to_string_lossy());
    let parameters = wide(arguments);
    // SAFETY: SHELLEXECUTEINFOW is plain data, and zero is the documented
    // start for each field the request does not set.
    let mut info: SHELLEXECUTEINFOW = unsafe { std::mem::zeroed() };
    info.cbSize = size_of::<SHELLEXECUTEINFOW>() as u32;
    info.fMask = SEE_MASK_NOCLOSEPROCESS | SEE_MASK_NOASYNC | SEE_MASK_FLAG_NO_UI;
    info.hwnd = window as *mut c_void;
    info.lpVerb = verb.as_ptr();
    info.lpFile = program.as_ptr();
    info.lpParameters = parameters.as_ptr();
    info.nShow = SW_HIDE;
    if unsafe { ShellExecuteExW(&mut info) } == 0 {
        let error = unsafe { GetLastError() };
        return Err(if error == ERROR_CANCELLED || standard_user() {
            refused()
        } else {
            again(format!(
                "Microsoft's Visual C++ runtime could not be installed. {}",
                std::io::Error::from_raw_os_error(error as i32)
            ))
        });
    }
    if info.hProcess.is_null() {
        return Err(again(
            "Microsoft's Visual C++ runtime could not be installed: Windows started no installer."
                .to_string(),
        ));
    }
    let mut code = 0u32;
    unsafe {
        WaitForSingleObject(info.hProcess, INFINITE);
        GetExitCodeProcess(info.hProcess, &mut code);
        CloseHandle(info.hProcess);
    }
    Ok(code)
}
