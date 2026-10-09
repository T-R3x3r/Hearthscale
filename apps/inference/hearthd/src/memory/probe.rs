//! What memory each graphics device and the system have free now. A
//! runtime's own figure is a view from its own process: on Windows, CUDA
//! counts memory the system could take back from other programs as free,
//! and a Vulkan budget leaves other programs out, so both state more than
//! a load can have. The probe reads the operating system and the driver
//! instead, and takes the runtime's figure only for a device neither
//! describes.

use serde::Serialize;

use crate::engines::Device;

const MIB: u64 = 1024 * 1024;

/// One device a runtime lists, with what the probe read for it.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceMemory {
    /// The runtime's name for the device, such as `CUDA0` or `Vulkan0`.
    pub id: String,
    pub name: String,
    pub total_mib: u64,
    pub free_mib: u64,
    /// The device takes its memory from the system's, as Apple silicon and
    /// integrated graphics do.
    pub unified: bool,
    pub source: Source,
}

/// Where a device's free figure comes from.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Source {
    /// The operating system or the driver reported it.
    System,
    /// Only the runtime's own view was there.
    Runtime,
}

#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemMemory {
    pub total_mib: u64,
    /// What a program can have now without the system paging.
    pub available_mib: u64,
    /// What the system can still commit: memory a program owns counts
    /// against the limit of RAM and page file together, not only RAM.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub commit_mib: Option<u64>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub devices: Vec<DeviceMemory>,
    pub system: SystemMemory,
}

impl Snapshot {
    pub fn device(&self, id: &str) -> Option<&DeviceMemory> {
        self.devices.iter().find(|device| device.id == id)
    }
}

/// Reads the system and every graphics device a runtime lists. The
/// runtime's CPU entry is the system's memory, read as such.
pub fn snapshot(listed: &[Device]) -> Snapshot {
    let system = system();
    let listed: Vec<&Device> = listed.iter().filter(|d| !d.id.starts_with("CPU")).collect();
    Snapshot {
        devices: platform::devices(&listed, &system),
        system,
    }
}

/// A device that shares the system's memory: what it may hold is what the
/// runtime says it can address, and what is free is what the system has.
fn unified(device: &Device, system: &SystemMemory) -> DeviceMemory {
    DeviceMemory {
        id: device.id.clone(),
        name: device.name.clone(),
        total_mib: device.total_mib,
        free_mib: system.available_mib.min(device.total_mib),
        unified: true,
        source: Source::System,
    }
}

/// A device the system does not describe, with the runtime's figures.
#[cfg(not(target_os = "macos"))]
fn runtime_view(device: &Device) -> DeviceMemory {
    DeviceMemory {
        id: device.id.clone(),
        name: device.name.clone(),
        total_mib: device.total_mib,
        free_mib: device.free_mib,
        unified: false,
        source: Source::Runtime,
    }
}

#[cfg(windows)]
pub fn system() -> SystemMemory {
    use windows_sys::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
    let mut status = MEMORYSTATUSEX {
        dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
        ..unsafe { std::mem::zeroed() }
    };
    if unsafe { GlobalMemoryStatusEx(&mut status) } == 0 {
        return SystemMemory {
            total_mib: 0,
            available_mib: 0,
            commit_mib: None,
        };
    }
    SystemMemory {
        total_mib: status.ullTotalPhys / MIB,
        available_mib: status.ullAvailPhys / MIB,
        commit_mib: Some(status.ullAvailPageFile / MIB),
    }
}

#[cfg(target_os = "linux")]
pub fn system() -> SystemMemory {
    let text = std::fs::read_to_string("/proc/meminfo").unwrap_or_default();
    let kib = |label: &str| {
        text.lines()
            .find_map(|line| line.strip_prefix(label))
            .and_then(|rest| rest.split_whitespace().next())
            .and_then(|kib| kib.parse::<u64>().ok())
            .unwrap_or(0)
    };
    SystemMemory {
        total_mib: kib("MemTotal:") / 1024,
        available_mib: kib("MemAvailable:") / 1024,
        commit_mib: None,
    }
}

#[cfg(target_os = "macos")]
pub fn system() -> SystemMemory {
    let output = |program: &str, args: &[&str]| {
        std::process::Command::new(program)
            .args(args)
            .output()
            .ok()
            .and_then(|out| String::from_utf8(out.stdout).ok())
    };
    let total = output("sysctl", &["-n", "hw.memsize"])
        .and_then(|text| text.trim().parse::<u64>().ok())
        .unwrap_or(0);
    // `vm_stat` states its page size in its heading and one page count per
    // line; free, inactive and speculative pages are the ones a program
    // can take.
    let available = output("vm_stat", &[])
        .and_then(|text| {
            let page = text
                .split("page size of ")
                .nth(1)?
                .split_whitespace()
                .next()?
                .parse::<u64>()
                .ok()?;
            let pages = |label: &str| {
                text.lines()
                    .find_map(|line| line.strip_prefix(label))
                    .and_then(|rest| rest.trim().trim_end_matches('.').parse::<u64>().ok())
                    .unwrap_or(0)
            };
            Some(
                (pages("Pages free:") + pages("Pages inactive:") + pages("Pages speculative:"))
                    * page,
            )
        })
        .unwrap_or(0);
    SystemMemory {
        total_mib: total / MIB,
        available_mib: available / MIB,
        commit_mib: None,
    }
}

/// Graphics memory the process listening on each of these loopback ports
/// holds on the device itself now, in MiB, by port. On Windows the driver
/// takes a program's graphics memory off a full device without an error,
/// to system memory or to disk, and the program then runs several times
/// slower; the fall shows here. Other systems fail the allocation instead,
/// and report nothing here.
pub fn resident_by_listener(ports: &[u16]) -> std::collections::HashMap<u16, u64> {
    platform::resident_by_listener(ports)
}

/// System memory the process listening on each of these loopback ports
/// holds now, in MiB, by port: on Windows its private bytes less its
/// graphics memory on the device, since Windows charges a program's device
/// memory to the commit as well; on Linux its resident memory. None on a
/// Mac, whose one pool the device's own figure already describes.
pub fn held_by_listener(ports: &[u16]) -> std::collections::HashMap<u16, u64> {
    platform::held_by_listener(ports)
}

/// The driver version of each graphics device the system describes, by
/// the device's name.
pub fn drivers() -> std::collections::HashMap<String, String> {
    platform::drivers()
}

/// The most memory a job's process held while it ran, in MiB.
#[derive(Clone, Copy, Debug)]
pub struct Peak {
    /// On its graphics devices, as read while it ran; none where the
    /// system names no process's graphics memory.
    pub graphics_mib: Option<u64>,
    /// In system memory: on Windows its commit less its graphics memory,
    /// since Windows charges a program's device memory to the commit as
    /// well; on Linux its peak resident memory. None on a Mac.
    pub system_mib: Option<u64>,
}

/// Follows one running process's memory: `sample` reads it while the
/// process runs, `peak` answers the most it held once it has exited and
/// before its handle closes.
pub struct Watch {
    pid: u32,
    graphics_mib: Option<u64>,
    resident_mib: Option<u64>,
    /// On Windows, the most commit less graphics memory one sample read.
    system_mib: Option<u64>,
}

impl Watch {
    pub fn new(pid: u32) -> Self {
        Self {
            pid,
            graphics_mib: None,
            resident_mib: None,
            system_mib: None,
        }
    }

    pub fn sample(&mut self, child: &std::process::Child) {
        let graphics = platform::graphics_of(self.pid);
        if let Some(mib) = graphics {
            self.graphics_mib = Some(self.graphics_mib.unwrap_or(0).max(mib));
        }
        if let Some(mib) = platform::resident_peak_of(self.pid) {
            self.resident_mib = Some(self.resident_mib.unwrap_or(0).max(mib));
        }
        if let Some((commit, _)) = platform::commit_of(child) {
            let system = commit.saturating_sub(graphics.unwrap_or(0));
            self.system_mib = Some(self.system_mib.unwrap_or(0).max(system));
        }
    }

    /// The most system memory the samples read so far: on Windows the
    /// commit less the graphics memory of one sample, on Linux the peak
    /// resident memory.
    pub fn system_mib(&self) -> Option<u64> {
        self.system_mib.or(self.resident_mib)
    }

    /// The most it held. On Windows the system memory is the larger of the
    /// peak commit less the peak graphics memory and what one sample read:
    /// the two peaks can come at other moments, as when a runtime stages
    /// its weights in system memory before it uploads them.
    pub fn peak(&self, child: &std::process::Child) -> Peak {
        let system_mib = match platform::commit_of(child) {
            Some((_, peak)) => Some(
                peak.saturating_sub(self.graphics_mib.unwrap_or(0))
                    .max(self.system_mib.unwrap_or(0)),
            ),
            None => self.resident_mib,
        };
        Peak {
            graphics_mib: self.graphics_mib,
            system_mib,
        }
    }
}

#[cfg(windows)]
mod platform {
    use std::collections::HashMap;

    use super::{runtime_view, unified, DeviceMemory, Source, SystemMemory, MIB};
    use crate::engines::Device;

    /// Below this much dedicated memory an adapter is integrated graphics,
    /// whose real pool is the system's.
    const INTEGRATED_MIB: u64 = 512;

    struct Adapter {
        name: String,
        dedicated_mib: u64,
        /// The adapter's name in the performance counters.
        instance: String,
        /// The user-mode driver's version, as `32.0.15.6094`.
        driver: Option<String>,
    }

    pub fn drivers() -> HashMap<String, String> {
        adapters()
            .into_iter()
            .filter_map(|adapter| Some((adapter.name, adapter.driver?)))
            .collect()
    }

    pub fn devices(listed: &[&Device], system: &SystemMemory) -> Vec<DeviceMemory> {
        let adapters = adapters();
        let used = counter("\\GPU Adapter Memory(*)\\Dedicated Usage");
        let mut taken = vec![false; adapters.len()];
        listed
            .iter()
            .map(|device| {
                let found = adapters.iter().enumerate().find(|(index, adapter)| {
                    !taken[*index] && adapter.name.eq_ignore_ascii_case(device.name.trim())
                });
                let Some((index, adapter)) = found else {
                    return runtime_view(device);
                };
                taken[index] = true;
                if adapter.dedicated_mib < INTEGRATED_MIB {
                    return unified(device, system);
                }
                match used.get(&adapter.instance) {
                    Some(bytes) => DeviceMemory {
                        id: device.id.clone(),
                        name: device.name.clone(),
                        total_mib: adapter.dedicated_mib,
                        free_mib: adapter.dedicated_mib.saturating_sub(bytes / MIB),
                        unified: false,
                        source: Source::System,
                    },
                    None => runtime_view(device),
                }
            })
            .collect()
    }

    /// The hardware adapters DXGI lists, with their dedicated memory and
    /// the instance name their counters carry, which is their LUID.
    fn adapters() -> Vec<Adapter> {
        use windows::core::Interface;
        use windows::Win32::Graphics::Dxgi::{
            CreateDXGIFactory1, IDXGIDevice, IDXGIFactory1, DXGI_ADAPTER_FLAG_SOFTWARE,
        };
        let Ok(factory) = (unsafe { CreateDXGIFactory1::<IDXGIFactory1>() }) else {
            return Vec::new();
        };
        let mut adapters = Vec::new();
        let mut index = 0;
        while let Ok(adapter) = unsafe { factory.EnumAdapters1(index) } {
            index += 1;
            let Ok(desc) = (unsafe { adapter.GetDesc1() }) else {
                continue;
            };
            if desc.Flags & DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32 != 0 {
                continue;
            }
            let length = desc
                .Description
                .iter()
                .position(|&c| c == 0)
                .unwrap_or(desc.Description.len());
            adapters.push(Adapter {
                name: String::from_utf16_lossy(&desc.Description[..length])
                    .trim()
                    .to_owned(),
                dedicated_mib: desc.DedicatedVideoMemory as u64 / MIB,
                instance: format!(
                    "luid_0x{:08x}_0x{:08x}_phys_0",
                    desc.AdapterLuid.HighPart as u32, desc.AdapterLuid.LowPart
                ),
                driver: unsafe { adapter.CheckInterfaceSupport(&IDXGIDevice::IID) }
                    .ok()
                    .map(|version| {
                        let part = |shift: u32| (version >> shift) & 0xffff;
                        format!("{}.{}.{}.{}", part(48), part(32), part(16), part(0))
                    }),
            });
        }
        adapters
    }

    /// One reading of a counter path with a `*` instance, as bytes by
    /// instance name, lower-case.
    fn counter(path: &str) -> HashMap<String, u64> {
        use windows_sys::Win32::System::Performance::{
            PdhAddEnglishCounterW, PdhCloseQuery, PdhCollectQueryData,
            PdhGetFormattedCounterArrayW, PdhOpenQueryW, PDH_FMT_COUNTERVALUE_ITEM_W,
            PDH_FMT_LARGE, PDH_MORE_DATA,
        };
        let mut values = HashMap::new();
        let wide: Vec<u16> = path.encode_utf16().chain(std::iter::once(0)).collect();
        unsafe {
            let mut query = std::ptr::null_mut();
            if PdhOpenQueryW(std::ptr::null(), 0, &mut query) != 0 {
                return values;
            }
            let mut counter = std::ptr::null_mut();
            if PdhAddEnglishCounterW(query, wide.as_ptr(), 0, &mut counter) == 0
                && PdhCollectQueryData(query) == 0
            {
                let mut size = 0u32;
                let mut count = 0u32;
                let status = PdhGetFormattedCounterArrayW(
                    counter,
                    PDH_FMT_LARGE,
                    &mut size,
                    &mut count,
                    std::ptr::null_mut(),
                );
                if status == PDH_MORE_DATA && size > 0 {
                    let items = (size as usize)
                        .div_ceil(std::mem::size_of::<PDH_FMT_COUNTERVALUE_ITEM_W>());
                    let mut buffer: Vec<PDH_FMT_COUNTERVALUE_ITEM_W> =
                        vec![Default::default(); items];
                    if PdhGetFormattedCounterArrayW(
                        counter,
                        PDH_FMT_LARGE,
                        &mut size,
                        &mut count,
                        buffer.as_mut_ptr(),
                    ) == 0
                    {
                        for item in &buffer[..count as usize] {
                            let mut end = item.szName;
                            while *end != 0 {
                                end = end.add(1);
                            }
                            let name = String::from_utf16_lossy(std::slice::from_raw_parts(
                                item.szName,
                                end.offset_from(item.szName) as usize,
                            ));
                            if item.FmtValue.CStatus == 0 {
                                let bytes = item.FmtValue.Anonymous.largeValue.max(0) as u64;
                                *values.entry(name.to_lowercase()).or_insert(0) += bytes;
                            }
                        }
                    }
                }
            }
            PdhCloseQuery(query);
        }
        values
    }

    pub fn resident_by_listener(ports: &[u16]) -> HashMap<u16, u64> {
        let pids = listening(ports);
        if pids.is_empty() {
            return HashMap::new();
        }
        dedicated(&pids)
    }

    pub fn held_by_listener(ports: &[u16]) -> HashMap<u16, u64> {
        use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System};
        let pids = listening(ports);
        if pids.is_empty() {
            return HashMap::new();
        }
        let on_device = dedicated(&pids);
        let wanted: Vec<Pid> = pids.keys().map(|pid| Pid::from_u32(*pid)).collect();
        let mut system = System::new();
        system.refresh_processes_specifics(
            ProcessesToUpdate::Some(&wanted),
            true,
            ProcessRefreshKind::nothing().with_memory(),
        );
        pids.iter()
            .filter_map(|(pid, port)| {
                let private = system.process(Pid::from_u32(*pid))?.virtual_memory() / MIB;
                let device = on_device.get(port).copied().unwrap_or(0);
                Some((*port, private.saturating_sub(device)))
            })
            .collect()
    }

    /// Graphics memory one process holds on its devices now, in MiB; none
    /// where the counters name no device memory of it.
    pub fn graphics_of(pid: u32) -> Option<u64> {
        let prefix = format!("pid_{pid}_");
        let held: Vec<u64> = counter("\\GPU Process Memory(*)\\Dedicated Usage")
            .into_iter()
            .filter(|(instance, _)| instance.starts_with(&prefix))
            .map(|(_, bytes)| bytes)
            .collect();
        (!held.is_empty()).then(|| held.iter().sum::<u64>() / MIB)
    }

    /// The system's own figures of a process's commit, in MiB: what it
    /// holds now, and the most it held, which the system keeps after the
    /// process exits while a handle to it is open.
    pub fn commit_of(child: &std::process::Child) -> Option<(u64, u64)> {
        use std::os::windows::io::AsRawHandle;
        use windows_sys::Win32::System::ProcessStatus::{
            K32GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS,
        };
        let mut counters: PROCESS_MEMORY_COUNTERS = unsafe { std::mem::zeroed() };
        let size = std::mem::size_of::<PROCESS_MEMORY_COUNTERS>() as u32;
        let read = unsafe { K32GetProcessMemoryInfo(child.as_raw_handle(), &mut counters, size) };
        (read != 0).then_some((
            counters.PagefileUsage as u64 / MIB,
            counters.PeakPagefileUsage as u64 / MIB,
        ))
    }

    pub fn resident_peak_of(_pid: u32) -> Option<u64> {
        None
    }

    /// The processes listening on these ports, by process id.
    fn listening(ports: &[u16]) -> HashMap<u32, u16> {
        listeners()
            .into_iter()
            .filter(|(port, _)| ports.contains(port))
            .map(|(port, pid)| (pid, port))
            .collect()
    }

    /// Graphics memory each of these processes holds on its devices, in
    /// MiB, by the port it listens on.
    fn dedicated(pids: &HashMap<u32, u16>) -> HashMap<u16, u64> {
        let mut resident = HashMap::new();
        for (instance, bytes) in counter("\\GPU Process Memory(*)\\Dedicated Usage") {
            let Some(port) = instance
                .strip_prefix("pid_")
                .and_then(|rest| rest.split('_').next())
                .and_then(|pid| pid.parse::<u32>().ok())
                .and_then(|pid| pids.get(&pid))
            else {
                continue;
            };
            *resident.entry(*port).or_insert(0) += bytes / MIB;
        }
        resident
    }

    /// Every IPv4 port a process listens on, with that process.
    fn listeners() -> Vec<(u16, u32)> {
        use windows_sys::Win32::NetworkManagement::IpHelper::{
            GetExtendedTcpTable, MIB_TCPROW_OWNER_PID, TCP_TABLE_OWNER_PID_LISTENER,
        };
        use windows_sys::Win32::Networking::WinSock::AF_INET;
        let mut size = 0u32;
        unsafe {
            GetExtendedTcpTable(
                std::ptr::null_mut(),
                &mut size,
                0,
                u32::from(AF_INET),
                TCP_TABLE_OWNER_PID_LISTENER,
                0,
            );
            let mut buffer = vec![0u32; (size as usize).div_ceil(4)];
            if buffer.is_empty()
                || GetExtendedTcpTable(
                    buffer.as_mut_ptr().cast(),
                    &mut size,
                    0,
                    u32::from(AF_INET),
                    TCP_TABLE_OWNER_PID_LISTENER,
                    0,
                ) != 0
            {
                return Vec::new();
            }
            let rows = std::slice::from_raw_parts(
                buffer.as_ptr().add(1).cast::<MIB_TCPROW_OWNER_PID>(),
                buffer[0] as usize,
            );
            rows.iter()
                .map(|row| {
                    (
                        u16::from_be((row.dwLocalPort & 0xffff) as u16),
                        row.dwOwningPid,
                    )
                })
                .collect()
        }
    }
}

#[cfg(target_os = "linux")]
mod platform {
    use std::collections::HashMap;

    use super::{runtime_view, unified, DeviceMemory, Source, SystemMemory, MIB};
    use crate::engines::Device;

    /// NVIDIA devices through NVML, AMD devices through the kernel's
    /// counters; a device that shares the system's memory is read as the
    /// system's.
    pub fn devices(listed: &[&Device], system: &SystemMemory) -> Vec<DeviceMemory> {
        let nvidia = nvidia();
        let amd = amd();
        let mut taken_nvidia = vec![false; nvidia.len()];
        let mut taken_amd = vec![false; amd.len()];
        listed
            .iter()
            .map(|device| {
                if let Some(index) = nvidia.iter().enumerate().position(|(index, card)| {
                    !taken_nvidia[index] && card.0.eq_ignore_ascii_case(device.name.trim())
                }) {
                    taken_nvidia[index] = true;
                    let (_, total, free) = &nvidia[index];
                    return DeviceMemory {
                        id: device.id.clone(),
                        name: device.name.clone(),
                        total_mib: *total,
                        free_mib: *free,
                        unified: false,
                        source: Source::System,
                    };
                }
                // The kernel names no AMD card; the runtime's total picks it,
                // within the few percent the two count differently.
                if let Some(index) = amd.iter().enumerate().position(|(index, (total, _))| {
                    !taken_amd[index] && total.abs_diff(device.total_mib) * 20 <= *total
                }) {
                    taken_amd[index] = true;
                    let (total, used) = amd[index];
                    if total < 512 {
                        return unified(device, system);
                    }
                    return DeviceMemory {
                        id: device.id.clone(),
                        name: device.name.clone(),
                        total_mib: total,
                        free_mib: total.saturating_sub(used),
                        unified: false,
                        source: Source::System,
                    };
                }
                runtime_view(device)
            })
            .collect()
    }

    /// Every NVIDIA device's name, total and free memory in MiB.
    fn nvidia() -> Vec<(String, u64, u64)> {
        let Ok(nvml) = nvml_wrapper::Nvml::init() else {
            return Vec::new();
        };
        let count = nvml.device_count().unwrap_or(0);
        (0..count)
            .filter_map(|index| {
                let device = nvml.device_by_index(index).ok()?;
                let memory = device.memory_info().ok()?;
                Some((device.name().ok()?, memory.total / MIB, memory.free / MIB))
            })
            .collect()
    }

    /// NVML states one driver for every NVIDIA device; the kernel states
    /// none for an AMD card.
    pub fn drivers() -> HashMap<String, String> {
        let Ok(nvml) = nvml_wrapper::Nvml::init() else {
            return HashMap::new();
        };
        let Ok(version) = nvml.sys_driver_version() else {
            return HashMap::new();
        };
        nvidia()
            .into_iter()
            .map(|(name, _, _)| (name, version.clone()))
            .collect()
    }

    /// Every AMD device's total and used memory in MiB.
    fn amd() -> Vec<(u64, u64)> {
        let Ok(cards) = std::fs::read_dir("/sys/class/drm") else {
            return Vec::new();
        };
        let mut found = Vec::new();
        for card in cards.flatten() {
            let path = card.path().join("device");
            let read = |name: &str| {
                std::fs::read_to_string(path.join(name))
                    .ok()?
                    .trim()
                    .parse::<u64>()
                    .ok()
            };
            if let (Some(total), Some(used)) =
                (read("mem_info_vram_total"), read("mem_info_vram_used"))
            {
                found.push((total / MIB, used / MIB));
            }
        }
        found.sort();
        found.dedup();
        found
    }

    pub fn resident_by_listener(_ports: &[u16]) -> HashMap<u16, u64> {
        HashMap::new()
    }

    pub fn graphics_of(_pid: u32) -> Option<u64> {
        None
    }

    pub fn commit_of(_child: &std::process::Child) -> Option<(u64, u64)> {
        None
    }

    /// The most resident memory a process has held, in MiB, as the kernel
    /// keeps it while the process runs.
    pub fn resident_peak_of(pid: u32) -> Option<u64> {
        let status = std::fs::read_to_string(format!("/proc/{pid}/status")).ok()?;
        let kib: u64 = status
            .lines()
            .find_map(|line| line.strip_prefix("VmHWM:"))?
            .split_whitespace()
            .next()?
            .parse()
            .ok()?;
        Some(kib / 1024)
    }

    /// A runtime's child names its port on its command line; its resident
    /// memory is what it holds of the system's.
    pub fn held_by_listener(ports: &[u16]) -> HashMap<u16, u64> {
        use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};
        let mut system = System::new();
        system.refresh_processes_specifics(
            ProcessesToUpdate::All,
            true,
            ProcessRefreshKind::nothing()
                .with_memory()
                .with_cmd(UpdateKind::OnlyIfNotSet),
        );
        let mut held = HashMap::new();
        for process in system.processes().values() {
            let port = process
                .cmd()
                .windows(2)
                .find(|pair| pair[0] == "--port")
                .and_then(|pair| pair[1].to_str()?.parse::<u16>().ok());
            if let Some(port) = port.filter(|port| ports.contains(port)) {
                held.insert(port, process.memory() / MIB);
            }
        }
        held
    }
}

#[cfg(target_os = "macos")]
mod platform {
    use std::collections::HashMap;

    use super::{unified, DeviceMemory, SystemMemory};
    use crate::engines::Device;

    /// Apple silicon has one pool: a Metal device may hold what the system
    /// lets the GPU address, and has what the system has free.
    pub fn devices(listed: &[&Device], system: &SystemMemory) -> Vec<DeviceMemory> {
        listed
            .iter()
            .map(|device| unified(device, system))
            .collect()
    }

    pub fn resident_by_listener(_ports: &[u16]) -> HashMap<u16, u64> {
        HashMap::new()
    }

    pub fn held_by_listener(_ports: &[u16]) -> HashMap<u16, u64> {
        HashMap::new()
    }

    pub fn graphics_of(_pid: u32) -> Option<u64> {
        None
    }

    pub fn commit_of(_child: &std::process::Child) -> Option<(u64, u64)> {
        None
    }

    pub fn resident_peak_of(_pid: u32) -> Option<u64> {
        None
    }

    /// The graphics driver ships inside macOS, whose version the report
    /// already carries.
    pub fn drivers() -> HashMap<String, String> {
        HashMap::new()
    }
}
