//! The report of a run that stopped: the failure, and the facts of this
//! computer that the Server's runtimes depend on, naming no person and no
//! file. It is sent to the Hearthscale service, or copied as lines a person
//! can read. The person's profile folder reads `%USERPROFILE%` and the
//! account's name `%USERNAME%` in every string.

use std::os::windows::ffi::OsStrExt;
use std::path::Path;
use std::sync::OnceLock;
use std::time::Duration;

use serde_json::Value;
use windows::core::{w, Interface, BSTR};
use windows::Win32::Graphics::Dxgi::{
    CreateDXGIFactory1, IDXGIDevice, IDXGIFactory1, DXGI_ADAPTER_FLAG_SOFTWARE,
};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoSetProxyBlanket, CoUninitialize, CLSCTX_INPROC_SERVER,
    COINIT_MULTITHREADED, EOAC_NONE, RPC_C_AUTHN_LEVEL_CALL, RPC_C_IMP_LEVEL_IMPERSONATE,
};
use windows::Win32::System::Rpc::{RPC_C_AUTHN_WINNT, RPC_C_AUTHZ_NONE};
use windows::Win32::System::Variant::{VariantClear, VARIANT, VT_BSTR};
use windows::Win32::System::Wmi::{
    IWbemLocator, WbemLocator, WBEM_FLAG_FORWARD_ONLY, WBEM_FLAG_RETURN_IMMEDIATELY,
};
use windows_sys::Win32::Globalization::GetACP;
use windows_sys::Win32::Storage::FileSystem::{GetDiskFreeSpaceExW, GetShortPathNameW};
use windows_sys::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
use winreg::enums::HKEY_LOCAL_MACHINE;
use winreg::RegKey;

use crate::vc_runtime::{self, LibraryState};

/// The longest a string of the report may be, and the failure's sentence,
/// in UTF-16 units as the api counts them.
const TEXT: usize = 500;
const MESSAGE: usize = 2000;
/// The most entries a list of the report holds, and the most runtimes.
const LIST: usize = 16;
const RUNTIMES: usize = 32;
/// The longest Security Center may take to give one antivirus product,
/// and to give them all.
const WMI_ROW_MS: i32 = 5000;
const WMI: Duration = Duration::from_secs(10);

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    format: u8,
    product: &'static str,
    installer: &'static str,
    release: Option<String>,
    stage: String,
    message: String,
    system: System,
    vc_runtime: Option<String>,
    libraries: Vec<Library>,
    runtimes: Vec<Runtime>,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct System {
    windows: String,
    arch: &'static str,
    cpu: String,
    memory_mib: u64,
    free_disk_mib: Option<u64>,
    gpus: Vec<Gpu>,
    code_page: u32,
    profile_ascii: bool,
    antivirus: Vec<String>,
    smart_app_control: Option<&'static str>,
    proxy: bool,
    elevated: bool,
}

#[derive(serde::Serialize)]
struct Gpu {
    name: String,
    driver: Option<String>,
}

#[derive(serde::Serialize)]
struct Library {
    name: String,
    system32: LibraryState,
    path: Vec<Copy>,
}

#[derive(serde::Serialize)]
struct Copy {
    folder: String,
    state: LibraryState,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct Runtime {
    name: String,
    build: String,
    selected: bool,
    installed: bool,
    state: String,
    reason: Option<String>,
    install_error: Option<String>,
}

/// A text that names the person, and the word written in its place.
struct Name {
    text: Vec<char>,
    with: &'static str,
    /// Matched only where no letter or digit adjoins it.
    word: bool,
}

/// The profile folder, its short 8.3 form, and the folder's own name,
/// which is the account's.
fn names() -> &'static [Name] {
    static NAMES: OnceLock<Vec<Name>> = OnceLock::new();
    NAMES.get_or_init(|| {
        let Some(profile) = std::env::var_os("USERPROFILE") else {
            return Vec::new();
        };
        let wide: Vec<u16> = profile.encode_wide().chain(Some(0)).collect();
        let mut buffer = [0u16; 1024];
        let length =
            unsafe { GetShortPathNameW(wide.as_ptr(), buffer.as_mut_ptr(), buffer.len() as u32) }
                as usize;
        let short = buffer
            .get(..length)
            .map(String::from_utf16_lossy)
            .unwrap_or_default();
        let leaf = Path::new(&profile)
            .file_name()
            .map(|leaf| leaf.to_string_lossy().into_owned())
            .unwrap_or_default();
        [
            (
                profile.to_string_lossy().into_owned(),
                "%USERPROFILE%",
                false,
            ),
            (short, "%USERPROFILE%", false),
            (leaf, "%USERNAME%", true),
        ]
        .into_iter()
        .map(|(text, with, word)| Name {
            text: text.trim_end_matches(['\\', '/']).chars().collect(),
            with,
            word,
        })
        .filter(|name| !name.text.is_empty())
        .collect()
    })
}

/// Writes its word in place of each text that names the person, in any
/// case and with `/` read as `\`, and cuts the text to `limit`.
fn clean(text: &str, limit: usize) -> String {
    let fold = |c: char| if c == '/' { '\\' } else { c };
    let same = |a: char, b: char| fold(a).to_lowercase().eq(fold(b).to_lowercase());
    let letter = |c: Option<&char>| c.is_some_and(|c| c.is_alphanumeric());
    let chars: Vec<char> = text.chars().collect();
    let mut out = String::with_capacity(text.len());
    let mut at = 0;
    'next: while at < chars.len() {
        for name in names() {
            let end = at + name.text.len();
            let found = end <= chars.len()
                && chars[at..end]
                    .iter()
                    .zip(&name.text)
                    .all(|(&a, &b)| same(a, b))
                && !(name.word
                    && (letter(at.checked_sub(1).and_then(|i| chars.get(i)))
                        || letter(chars.get(end))));
            if found {
                out.push_str(name.with);
                at = end;
                continue 'next;
            }
        }
        out.push(chars[at]);
        at += 1;
    }
    cut(&out, limit)
}

fn cut(text: &str, limit: usize) -> String {
    let mut units = 0;
    text.chars()
        .take_while(|c| {
            units += c.len_utf16();
            units <= limit
        })
        .collect()
}

fn short(text: &str) -> String {
    clean(text, TEXT)
}

/// The product name, version and build Windows records. Windows 11 keeps
/// the product name `Windows 10` in this key, so the build number names
/// the release.
fn windows() -> String {
    let Ok(key) = RegKey::predef(HKEY_LOCAL_MACHINE)
        .open_subkey(r"SOFTWARE\Microsoft\Windows NT\CurrentVersion")
    else {
        return String::new();
    };
    let value = |name: &str| key.get_value::<String, _>(name).unwrap_or_default();
    let build = value("CurrentBuild");
    let mut product = value("ProductName");
    if build.parse::<u32>().is_ok_and(|number| number >= 22000) {
        product = product.replacen("Windows 10", "Windows 11", 1);
    }
    let release = value("DisplayVersion");
    let mut words = product;
    if !release.is_empty() {
        words.push(' ');
        words.push_str(&release);
    }
    match key.get_value::<u32, _>("UBR") {
        Ok(update) => format!("{words}, build {build}.{update}"),
        Err(_) => format!("{words}, build {build}"),
    }
}

/// The machine Windows runs on, which an x64 program on an Arm computer
/// does not share.
fn arch() -> &'static str {
    match vc_runtime::native() {
        LibraryState::Arm64 => "arm64",
        _ => "x64",
    }
}

fn cpu() -> String {
    RegKey::predef(HKEY_LOCAL_MACHINE)
        .open_subkey(r"HARDWARE\DESCRIPTION\System\CentralProcessor\0")
        .and_then(|key| key.get_value::<String, _>("ProcessorNameString"))
        .map(|name| name.trim().to_owned())
        .unwrap_or_default()
}

fn memory_mib() -> u64 {
    // SAFETY: MEMORYSTATUSEX is plain data the call fills.
    let mut status: MEMORYSTATUSEX = unsafe { std::mem::zeroed() };
    status.dwLength = size_of::<MEMORYSTATUSEX>() as u32;
    unsafe { GlobalMemoryStatusEx(&mut status) };
    status.ullTotalPhys >> 20
}

/// The space free to this account, in bytes, on the drive that holds the
/// folder, read at the nearest folder of its path that exists.
pub(crate) fn free_bytes(folder: &Path) -> std::io::Result<u64> {
    let existing = folder.ancestors().find(|a| a.is_dir()).unwrap_or(folder);
    let wide: Vec<u16> = existing.as_os_str().encode_wide().chain(Some(0)).collect();
    let mut free = 0u64;
    let read = unsafe {
        GetDiskFreeSpaceExW(
            wide.as_ptr(),
            &mut free,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
        )
    };
    if read == 0 {
        Err(std::io::Error::last_os_error())
    } else {
        Ok(free)
    }
}

/// The space free to this account on the drive that holds the Server's
/// data.
fn free_disk_mib() -> Option<u64> {
    let folder = std::env::var_os("LOCALAPPDATA")?;
    free_bytes(Path::new(&folder)).ok().map(|free| free >> 20)
}

/// Each hardware graphics adapter DXGI lists, with the version of the
/// driver its user-mode part reports.
fn gpus() -> Vec<Gpu> {
    let Ok(factory) = (unsafe { CreateDXGIFactory1::<IDXGIFactory1>() }) else {
        return Vec::new();
    };
    let mut gpus = Vec::new();
    for index in 0.. {
        let Ok(adapter) = (unsafe { factory.EnumAdapters1(index) }) else {
            break;
        };
        let Ok(description) = (unsafe { adapter.GetDesc1() }) else {
            continue;
        };
        if description.Flags & DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32 != 0 {
            continue;
        }
        let name = &description.Description;
        let length = name.iter().position(|&c| c == 0).unwrap_or(name.len());
        let driver = unsafe { adapter.CheckInterfaceSupport(&IDXGIDevice::IID) }
            .ok()
            .map(|version| {
                let v = version as u64;
                format!(
                    "{}.{}.{}.{}",
                    v >> 48,
                    (v >> 32) & 0xffff,
                    (v >> 16) & 0xffff,
                    v & 0xffff
                )
            });
        gpus.push(Gpu {
            name: short(&String::from_utf16_lossy(&name[..length])),
            driver,
        });
    }
    gpus.truncate(LIST);
    gpus
}

/// Whether the person's profile folder is named in ASCII alone, which
/// some runtimes need to load a file from under it.
fn profile_ascii() -> bool {
    std::env::var_os("USERPROFILE")
        .and_then(|profile| profile.to_str().map(str::is_ascii))
        .unwrap_or(false)
}

/// The antivirus products Windows Security Center lists, read from WMI on
/// a thread of its own, so COM is set up and torn down there alone. A
/// Windows with no Security Center, as Windows Server, lists none, and so
/// does one whose WMI does not answer in time.
fn antivirus() -> Vec<String> {
    let (sender, receiver) = std::sync::mpsc::channel();
    std::thread::spawn(move || unsafe {
        let set_up = CoInitializeEx(None, COINIT_MULTITHREADED);
        let _ = sender.send(security_center().unwrap_or_default());
        if set_up.is_ok() {
            CoUninitialize();
        }
    });
    receiver.recv_timeout(WMI).unwrap_or_default()
}

unsafe fn security_center() -> windows::core::Result<Vec<String>> {
    let locator: IWbemLocator = CoCreateInstance(&WbemLocator, None, CLSCTX_INPROC_SERVER)?;
    let none = BSTR::new();
    let services = locator.ConnectServer(
        &BSTR::from(r"ROOT\SecurityCenter2"),
        &none,
        &none,
        &none,
        0,
        &none,
        None,
    )?;
    CoSetProxyBlanket(
        &services,
        RPC_C_AUTHN_WINNT,
        RPC_C_AUTHZ_NONE,
        None,
        RPC_C_AUTHN_LEVEL_CALL,
        RPC_C_IMP_LEVEL_IMPERSONATE,
        None,
        EOAC_NONE,
    )?;
    let rows = services.ExecQuery(
        &BSTR::from("WQL"),
        &BSTR::from("SELECT displayName FROM AntiVirusProduct"),
        WBEM_FLAG_FORWARD_ONLY | WBEM_FLAG_RETURN_IMMEDIATELY,
        None,
    )?;
    let mut products = Vec::new();
    while products.len() < LIST {
        let mut row = [None];
        let mut returned = 0;
        rows.Next(WMI_ROW_MS, &mut row, &mut returned).ok()?;
        let Some(object) = row[0].take().filter(|_| returned == 1) else {
            break;
        };
        let mut value = VARIANT::default();
        object.Get(w!("displayName"), 0, &mut value, None, None)?;
        if value.Anonymous.Anonymous.vt == VT_BSTR {
            products.push(short(
                &value.Anonymous.Anonymous.Anonymous.bstrVal.to_string(),
            ));
        }
        VariantClear(&mut value)?;
    }
    Ok(products)
}

/// Smart App Control's state, where Windows records one.
fn smart_app_control() -> Option<&'static str> {
    let state: u32 = RegKey::predef(HKEY_LOCAL_MACHINE)
        .open_subkey(r"SYSTEM\CurrentControlSet\Control\CI\Policy")
        .and_then(|key| key.get_value("VerifiedAndReputablePolicyState"))
        .ok()?;
    match state {
        0 => Some("off"),
        1 => Some("on"),
        2 => Some("evaluation"),
        _ => None,
    }
}

/// Each library of the Visual C++ runtime, and the Vulkan loader: the
/// System32 copy, and each copy in a folder the PATH names.
fn libraries() -> Vec<Library> {
    let system32 = vc_runtime::system32();
    let same = |a: &Path, b: &Path| {
        a.to_string_lossy()
            .trim_end_matches('\\')
            .eq_ignore_ascii_case(b.to_string_lossy().trim_end_matches('\\'))
    };
    let path = std::env::var_os("PATH").unwrap_or_default();
    let folders: Vec<_> = std::env::split_paths(&path)
        .filter(|folder| !folder.as_os_str().is_empty() && !same(folder, &system32))
        .collect();
    vc_runtime::LIBRARIES
        .iter()
        .chain(&["vulkan-1.dll"])
        .map(|name| Library {
            name: name.to_string(),
            system32: vc_runtime::state(&system32.join(name)),
            path: folders
                .iter()
                .filter(|folder| folder.join(name).exists())
                .take(LIST)
                .map(|folder| Copy {
                    folder: short(&folder.to_string_lossy()),
                    state: vc_runtime::state(&folder.join(name)),
                })
                .collect(),
        })
        .take(LIST)
        .collect()
}

/// The rows of the Server's runtimes that bear on a run: the selected
/// ones, and each one on disk, on its way or whose download failed.
fn runtimes(engines: &Value) -> Vec<Runtime> {
    let selected: Vec<&str> = engines["selected"]
        .as_object()
        .map(|kinds| kinds.values().filter_map(Value::as_str).collect())
        .unwrap_or_default();
    let text = |value: &Value| short(value.as_str().unwrap_or(""));
    let optional = |value: &Value| value.as_str().map(short);
    engines["engines"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|row| {
            let name = row["name"].as_str().unwrap_or("");
            let build = row["build"].as_str().unwrap_or("");
            let chosen = selected.contains(&format!("{name}@{build}").as_str());
            let installed = row["installed"] == true;
            let bears = chosen
                || installed
                || row["installing"].is_object()
                || row["installError"].is_string();
            bears.then(|| Runtime {
                name: short(name),
                build: short(build),
                selected: chosen,
                installed,
                state: text(&row["status"]["state"]),
                reason: optional(&row["status"]["reason"]),
                install_error: optional(&row["installError"]),
            })
        })
        .take(RUNTIMES)
        .collect()
}

/// Gathers the report of the failure the window shows at `stage`. The
/// Server's runtimes are read from `engines`, its `/local/engines`, where
/// a Server answered.
pub fn collect(
    stage: &str,
    message: &str,
    release: Option<String>,
    engines: Option<Value>,
) -> Report {
    Report {
        format: 1,
        product: if cfg!(feature = "server") {
            "server"
        } else {
            "hearthscale"
        },
        installer: env!("CARGO_PKG_VERSION"),
        release: release.map(|r| short(&r)),
        stage: cut(stage, 40),
        message: clean(message, MESSAGE),
        system: System {
            windows: short(&windows()),
            arch: arch(),
            cpu: short(&cpu()),
            memory_mib: memory_mib(),
            free_disk_mib: free_disk_mib(),
            gpus: gpus(),
            code_page: unsafe { GetACP() },
            profile_ascii: profile_ascii(),
            antivirus: antivirus(),
            smart_app_control: smart_app_control(),
            proxy: crate::net::proxy_set(),
            elevated: vc_runtime::elevated(),
        },
        vc_runtime: vc_runtime::registered().map(|v| short(&v)),
        libraries: libraries(),
        runtimes: engines.as_ref().map(runtimes).unwrap_or_default(),
    }
}

/// The service that takes reports: `HEARTHSCALE_API` where it names one.
fn service() -> String {
    std::env::var("HEARTHSCALE_API").unwrap_or_else(|_| "https://hearthscale.com".to_string())
}

/// Posts the report to the service. The failure is a sentence that names
/// its cause.
pub fn send(report: &Report) -> Result<(), String> {
    let url = format!("{}/api/install-reports", service().trim_end_matches('/'));
    match crate::net::post(&url)?.send_json(report) {
        Ok(_) => Ok(()),
        Err(ureq::Error::Status(429, _)) => Err(
            "The report was not sent: this computer sent too many reports. Try again later."
                .to_string(),
        ),
        Err(ureq::Error::Status(code, _)) => Err(format!(
            "The report was not sent: the Hearthscale service refused it (HTTP {code})."
        )),
        Err(e) => Err(format!(
            "The report was not sent: the Hearthscale service could not be reached. {e}"
        )),
    }
}

pub fn lines(report: &Report) -> String {
    let mut out = vec![
        format!(
            "{} Setup {} stopped at {}.",
            crate::product::NAME,
            report.installer,
            report.stage
        ),
        report.message.clone(),
        String::new(),
        format!(
            "Release: {}",
            report.release.as_deref().unwrap_or("not read")
        ),
        format!(
            "Windows: {} ({})",
            report.system.windows, report.system.arch
        ),
        format!("Processor: {}", report.system.cpu),
        format!("Memory: {} MiB", report.system.memory_mib),
    ];
    if let Some(free) = report.system.free_disk_mib {
        out.push(format!("Free space: {free} MiB"));
    }
    for gpu in &report.system.gpus {
        out.push(match &gpu.driver {
            Some(driver) => format!("Graphics: {}, driver {driver}", gpu.name),
            None => format!("Graphics: {}", gpu.name),
        });
    }
    let yes = |fact: bool| if fact { "yes" } else { "no" };
    out.extend([
        format!("Code page: {}", report.system.code_page),
        format!(
            "Profile folder in ASCII: {}",
            yes(report.system.profile_ascii)
        ),
        format!(
            "Antivirus: {}",
            if report.system.antivirus.is_empty() {
                "none listed".to_string()
            } else {
                report.system.antivirus.join(", ")
            }
        ),
        format!(
            "Smart App Control: {}",
            report.system.smart_app_control.unwrap_or("not recorded")
        ),
        format!("Proxy: {}", yes(report.system.proxy)),
        format!("Administrator: {}", yes(report.system.elevated)),
    ]);
    out.push(format!(
        "Visual C++ runtime: {}",
        report.vc_runtime.as_deref().unwrap_or("not registered")
    ));
    for library in &report.libraries {
        let mut line = format!("{}: System32 {}", library.name, library.system32.word());
        for copy in &library.path {
            line.push_str(&format!("; {} {}", copy.folder, copy.state.word()));
        }
        out.push(line);
    }
    for runtime in &report.runtimes {
        let mut facts = Vec::new();
        if runtime.selected {
            facts.push("selected".to_string());
        }
        facts.push(
            if runtime.installed {
                "installed"
            } else {
                "not installed"
            }
            .to_string(),
        );
        facts.push(runtime.state.clone());
        facts.extend(runtime.reason.clone());
        facts.extend(runtime.install_error.clone());
        out.push(format!(
            "Runtime {}@{}: {}",
            runtime.name,
            runtime.build,
            facts.join(", ")
        ));
    }
    out.join("\r\n")
}
