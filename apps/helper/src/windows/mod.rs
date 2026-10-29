//! The watches on Windows. Held hotkeys and the program in front need a
//! thread with a message loop (`ui`); program starts and ends are read
//! from the process list each second (`programs`); a device in use from
//! the audio sessions and the camera's sensor reports (`in_use`); devices
//! connected and removed from the configuration manager (`devices`). The
//! sound of one program comes from the system's process loopback
//! (`sound`), and the game controllers from XInput (`controllers`). No
//! watch hears Hearthscale's own programs, and no capture takes their
//! sound; the `own` request names them by their paths.

pub mod controllers;
mod devices;
mod front;
mod in_use;
mod keys;
mod programs;
pub mod sound;
mod ui;

use std::collections::BTreeMap;
use std::ffi::c_void;
use std::path::Path;
use std::ptr::null_mut;
use std::sync::RwLock;

use windows::Wdk::System::SystemInformation::{NtQuerySystemInformation, SYSTEM_INFORMATION_CLASS};
use windows::Win32::Foundation::{HANDLE, UNICODE_STRING};
use windows::Win32::Storage::FileSystem::QueryDosDeviceW;
use windows::Win32::System::Com::CoTaskMemFree;
use windows::Win32::UI::Shell::{FOLDERID_ProgramData, KF_FLAG_DONT_VERIFY, SHGetKnownFolderPath};
use windows::core::{PCWSTR, PWSTR};

use crate::protocol::{ProgramEvent, Watch};

/// Hearthscale's own programs and the folders that hold only them, in
/// lowercase, as the system names image files: `\Device\HarddiskVolume3\…`.
static OWN: RwLock<Vec<String>> = RwLock::new(Vec::new());

/// The class of `NtQuerySystemInformation` that names a process's image
/// file without a handle to the process, so it also reads the processes
/// of another account, such as the sandbox's.
const SYSTEM_PROCESS_ID_INFORMATION: SYSTEM_INFORMATION_CLASS = SYSTEM_INFORMATION_CLASS(88);

#[repr(C)]
struct ProcessIdInformation {
    process: HANDLE,
    image: UNICODE_STRING,
}

/// A program watch, with its names in lowercase.
#[derive(Debug, Clone)]
struct ProgramWatch {
    watch: String,
    events: Vec<ProgramEvent>,
    programs: Option<Vec<String>>,
}

impl ProgramWatch {
    fn hears(&self, event: ProgramEvent, program: &str) -> bool {
        self.events.contains(&event)
            && self
                .programs
                .as_ref()
                .is_none_or(|names| names.contains(&program.to_lowercase()))
    }
}

/// Names Hearthscale's own programs, and the folder of the sandbox
/// helper's copies, in place of the last ones.
pub fn own(own: &[String]) {
    *OWN.write().expect("the own programs are never poisoned") = own
        .iter()
        .cloned()
        .chain(sandbox_helpers())
        .map(|path| device_path(path.trim_end_matches('\\')).to_lowercase())
        .collect();
}

/// Applies the watches in place of the last ones; answers the refused,
/// each with its reason.
pub fn watch(watches: Vec<Watch>) -> BTreeMap<String, String> {
    let (mut hotkeys, mut programs, mut in_use, mut devices) = (vec![], vec![], vec![], vec![]);
    for watch in watches {
        match watch {
            Watch::Hotkey { watch, keys } => hotkeys.push((watch, keys)),
            Watch::Program {
                watch,
                events,
                programs: names,
            } => programs.push(ProgramWatch {
                watch,
                events,
                programs: names.map(|names| names.iter().map(|n| n.to_lowercase()).collect()),
            }),
            Watch::DeviceInUse { watch, devices } => in_use.push((watch, devices)),
            Watch::Device { watch, filters } => devices.push((watch, filters)),
        }
    }
    let mut refused = BTreeMap::new();
    let fronts = programs.clone();
    refused.extend(ui::run(move || {
        let mut refused = front::set(fronts);
        refused.extend(keys::set(hotkeys));
        refused
    }));
    programs::set(programs);
    refused.extend(in_use::set(in_use));
    refused.extend(devices::set(devices));
    refused
}

/// Reports the media keys from now on, or no more.
pub fn media_keys(on: bool) -> Result<(), String> {
    ui::run(move || keys::media(on))
}

/// The vendor's and the product's ids of every keyboard and mouse present.
pub fn input_devices() -> Result<Vec<(String, String)>, String> {
    Ok(devices::input_devices())
}

/// The folder the platform places the copies of its sandbox helper in,
/// which run as the sandbox account: `hearthscale` in the system's
/// ProgramData folder, as `apps/srt-win` names it.
fn sandbox_helpers() -> Option<String> {
    let found =
        unsafe { SHGetKnownFolderPath(&FOLDERID_ProgramData, KF_FLAG_DONT_VERIFY, None) }.ok()?;
    let base = unsafe { found.to_string() };
    unsafe { CoTaskMemFree(Some(found.0 as *const c_void)) };
    Some(format!("{}\\hearthscale", base.ok()?))
}

/// Whether a program's path, as `program_path` names it, is one of
/// Hearthscale's own programs.
fn is_own(path: &str) -> bool {
    let path = path.to_lowercase();
    OWN.read()
        .expect("the own programs are never poisoned")
        .iter()
        .any(|own| {
            path.strip_prefix(own.as_str())
                .is_some_and(|rest| rest.is_empty() || rest.starts_with('\\'))
        })
}

/// The path of a process's image file as the system names it,
/// `\Device\HarddiskVolume3\…`; none for a process that has ended.
fn program_path(pid: u32) -> Option<String> {
    let mut name = vec![0u16; usize::from(u16::MAX / 2)];
    let mut info = ProcessIdInformation {
        process: HANDLE(pid as usize as *mut c_void),
        image: UNICODE_STRING {
            Length: 0,
            MaximumLength: u16::MAX - 1,
            Buffer: PWSTR(name.as_mut_ptr()),
        },
    };
    let read = unsafe {
        NtQuerySystemInformation(
            SYSTEM_PROCESS_ID_INFORMATION,
            (&raw mut info).cast(),
            size_of::<ProcessIdInformation>() as u32,
            null_mut(),
        )
    };
    let len = usize::from(info.image.Length / 2);
    (read.is_ok() && len > 0).then(|| String::from_utf16_lossy(&name[..len]))
}

/// A path with its drive written as the device the drive stands for,
/// as the system names image files.
fn device_path(path: &str) -> String {
    let Some((drive, rest)) = path.split_at_checked(2).filter(|(d, _)| d.ends_with(':')) else {
        return path.to_owned();
    };
    let mut device = [0u16; 512];
    let len = unsafe { QueryDosDeviceW(PCWSTR(wide_z(drive).as_ptr()), Some(&mut device)) };
    if len == 0 {
        return path.to_owned();
    }
    let end = device.iter().position(|&c| c == 0).unwrap_or(device.len());
    format!("{}{rest}", String::from_utf16_lossy(&device[..end]))
}

fn file_name(path: &str) -> &str {
    Path::new(path)
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or(path)
}

/// A string the system wrote as UTF-16 up to its terminating zero.
///
/// # Safety
/// `text` points at a zero-terminated UTF-16 string.
unsafe fn wide(text: *const u16) -> String {
    let mut len = 0;
    while unsafe { *text.add(len) } != 0 {
        len += 1;
    }
    String::from_utf16_lossy(unsafe { std::slice::from_raw_parts(text, len) })
}

/// A string as the system reads it: UTF-16 with a terminating zero.
fn wide_z(text: &str) -> Vec<u16> {
    text.encode_utf16().chain(Some(0)).collect()
}
