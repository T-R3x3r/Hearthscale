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
    /// What the system can still commit. Windows counts the memory a
    /// program commits against the limit of RAM and page files together,
    /// whether or not the program touches it, and grows a page file it
    /// manages when the commit reaches that limit: what can still be
    /// committed is the limit less the commit, and the growth of the page
    /// files the Server counts on (`page_file_growth_mib` on Windows).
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
        commit_mib: Some(
            status.ullAvailPageFile / MIB
                + platform::page_file_growth_mib(status.ullTotalPhys / MIB),
        ),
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
    let total = kib("MemTotal:") / 1024;
    let available = kib("MemAvailable:") / 1024;
    let (total_mib, available_mib) = match cgroup_room() {
        Some(limit) => (total.min(limit.limit_mib), available.min(limit.room_mib)),
        None => (total, available),
    };
    SystemMemory {
        total_mib,
        available_mib,
        commit_mib: None,
    }
}

pub fn has_devices_of(make: &str) -> bool {
    platform::makes().contains(&make)
}

#[cfg(target_os = "linux")]
struct CgroupLimit {
    limit_mib: u64,
    room_mib: u64,
}

#[cfg(target_os = "linux")]
fn cgroup_room() -> Option<CgroupLimit> {
    use std::path::Path;
    let root = Path::new("/sys/fs/cgroup");
    let v2 = root.join("cgroup.controllers").exists();
    let (mount, [limit_file, usage_file, cache_field, mapped_field]) = if v2 {
        (
            root.to_path_buf(),
            ["memory.max", "memory.current", "file", "file_mapped"],
        )
    } else {
        (
            root.join("memory"),
            [
                "memory.limit_in_bytes",
                "memory.usage_in_bytes",
                "total_cache",
                "total_mapped_file",
            ],
        )
    };
    let own = std::fs::read_to_string("/proc/self/cgroup").ok()?;
    let path = own.lines().find_map(|line| {
        let mut fields = line.splitn(3, ':');
        let (_, controllers, path) = (fields.next()?, fields.next()?, fields.next()?);
        let ours = if v2 {
            controllers.is_empty()
        } else {
            controllers.split(',').any(|name| name == "memory")
        };
        ours.then_some(path)
    })?;
    let number =
        |path: &Path| -> Option<u64> { std::fs::read_to_string(path).ok()?.trim().parse().ok() };
    let room_in = |dir: &Path| -> Option<(u64, u64)> {
        let limit = number(&dir.join(limit_file))?;
        let used = number(&dir.join(usage_file))?;
        let stat = std::fs::read_to_string(dir.join("memory.stat")).unwrap_or_default();
        let field = |name: &str| -> u64 {
            stat.lines()
                .find_map(|line| {
                    line.strip_prefix(name)?
                        .strip_prefix(' ')?
                        .trim()
                        .parse()
                        .ok()
                })
                .unwrap_or(0)
        };
        let unmapped_cache = field(cache_field).saturating_sub(field(mapped_field));
        Some((
            limit,
            limit.saturating_sub(used.saturating_sub(unmapped_cache)),
        ))
    };
    let start = mount.join(path.trim_start_matches('/'));
    let found: Vec<(u64, u64)> = start
        .ancestors()
        .take_while(|dir| dir.starts_with(&mount))
        .filter_map(room_in)
        .collect();
    Some(CgroupLimit {
        limit_mib: found.iter().map(|(limit, _)| *limit).min()? / MIB,
        room_mib: found.iter().map(|(_, room)| *room).min()? / MIB,
    })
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

/// The most memory a process held, in MiB. A program may commit far more
/// memory than it touches: what it touches takes RAM, what it commits
/// takes room in the system's commit, and the two are weighed apart.
#[derive(Clone, Copy, Debug, Default)]
pub struct Peak {
    /// On its graphics devices, as read while it ran: a card's own memory,
    /// and all an integrated adapter uses for it; none where the system
    /// names no process's graphics memory, as on Linux and on a Mac.
    pub graphics_mib: Option<u64>,
    /// The system memory it touched, each part once: on Windows its working
    /// set, or what cards of their own use for it in system memory where
    /// that is more; on Linux its resident memory. None on a Mac.
    pub resident_mib: Option<u64>,
    /// What it committed, its graphics memory included, which Windows
    /// charges to the commit too. None off Windows.
    pub commit_mib: Option<u64>,
}

/// Whether the system names what one process holds: Windows and Linux do,
/// macOS does not.
pub const READS_PROCESSES: bool = cfg!(any(windows, target_os = "linux"));

/// What a process holds now and the most it has held, as the system
/// keeps them, in MiB.
struct Counters {
    now: Peak,
    peak: Peak,
}

/// What one process holds through its graphics adapters now, in MiB.
#[derive(Clone, Copy, Default)]
struct Adapters {
    /// A card's own memory, and all an integrated adapter uses for it,
    /// which is the system's and lies outside the working set; none where
    /// the system names none of it.
    graphics_mib: Option<u64>,
    /// What cards of their own use for it in system memory: the buffers it
    /// pins for them, which its working set holds too, and what a driver
    /// moves there from a full card, which it does not.
    shared_mib: u64,
}

/// Follows one running process's memory: `sample` reads it while the
/// process runs, `count` reads only its working set and commit, which
/// costs far less, `now` and `held` answer what the last readings saw and
/// the most they saw, and `peak` the most it held once it has exited and
/// before its handle closes.
pub struct Watch {
    pid: u32,
    held: Peak,
    /// What the last readings saw.
    now: Peak,
    /// The system's own peaks as the last reading saw them: Linux drops
    /// them once the process is gone.
    peaked: Peak,
    /// The counter instances of the integrated adapters.
    integrated: Vec<String>,
    /// What cards of their own use for the process in system memory, as
    /// the last sample read it and at its most.
    shared_mib: u64,
    shared_peak_mib: u64,
}

impl Watch {
    pub fn new(pid: u32) -> Self {
        Self {
            pid,
            held: Peak::default(),
            now: Peak::default(),
            peaked: Peak::default(),
            integrated: platform::integrated(),
            shared_mib: 0,
            shared_peak_mib: 0,
        }
    }

    pub fn sample(&mut self, child: &std::process::Child) {
        let adapters = platform::graphics_of(self.pid, &self.integrated);
        self.now.graphics_mib = adapters.graphics_mib;
        self.held.graphics_mib = self.held.graphics_mib.max(adapters.graphics_mib);
        self.shared_mib = adapters.shared_mib;
        self.shared_peak_mib = self.shared_peak_mib.max(adapters.shared_mib);
        self.count(child);
    }

    pub fn count(&mut self, child: &std::process::Child) {
        if let Some(counters) = platform::counters_of(child) {
            self.now.resident_mib = counters
                .now
                .resident_mib
                .map(|mib| mib.max(self.shared_mib));
            self.now.commit_mib = counters.now.commit_mib;
            self.held.resident_mib = self.held.resident_mib.max(self.now.resident_mib);
            self.held.commit_mib = self.held.commit_mib.max(self.now.commit_mib);
            self.peaked = counters.peak;
        }
    }

    /// The most each reading saw so far.
    pub fn held(&self) -> Peak {
        self.held
    }

    /// What the last readings saw.
    pub fn now(&self) -> Peak {
        self.now
    }

    /// The most it held: the system's own peaks of its working set and its
    /// commit, as it keeps them once the process has exited or as the last
    /// reading saw them, the working set's no less than the most cards of
    /// their own used for it in system memory, and never less than a
    /// reading saw.
    pub fn peak(&self, child: &std::process::Child) -> Peak {
        let kept = platform::counters_of(child).map_or(self.peaked, |c| c.peak);
        let touched = kept.resident_mib.map(|mib| mib.max(self.shared_peak_mib));
        Peak {
            graphics_mib: self.held.graphics_mib,
            resident_mib: self.held.resident_mib.max(touched),
            commit_mib: self.held.commit_mib.max(kept.commit_mib),
        }
    }
}

#[cfg(windows)]
mod platform {
    use std::collections::HashMap;

    use super::{
        runtime_view, unified, Adapters, Counters, DeviceMemory, Peak, Source, SystemMemory, MIB,
    };
    use crate::engines::Device;

    /// Below this much dedicated memory an adapter is integrated graphics,
    /// whose real pool is the system's.
    const INTEGRATED_MIB: u64 = 512;

    struct Adapter {
        name: String,
        vendor: u32,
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

    pub fn makes() -> Vec<&'static str> {
        adapters()
            .iter()
            .filter_map(|adapter| match adapter.vendor {
                0x10de => Some("NVIDIA"),
                0x1002 => Some("AMD"),
                0x8086 => Some("Intel"),
                _ => None,
            })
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
                vendor: desc.VendorId,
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
        counters(&[path]).pop().unwrap_or_default()
    }

    /// One reading of several counter paths with a `*` instance, taken
    /// together, each as bytes by instance name, lower-case.
    fn counters(paths: &[&str]) -> Vec<HashMap<String, u64>> {
        use windows_sys::Win32::System::Performance::{
            PdhAddEnglishCounterW, PdhCloseQuery, PdhCollectQueryData, PdhOpenQueryW,
        };
        let mut readings = vec![HashMap::new(); paths.len()];
        unsafe {
            let mut query = std::ptr::null_mut();
            if PdhOpenQueryW(std::ptr::null(), 0, &mut query) != 0 {
                return readings;
            }
            let handles: Vec<_> = paths
                .iter()
                .map(|path| {
                    let wide: Vec<u16> = path.encode_utf16().chain(std::iter::once(0)).collect();
                    let mut counter = std::ptr::null_mut();
                    (PdhAddEnglishCounterW(query, wide.as_ptr(), 0, &mut counter) == 0)
                        .then_some(counter)
                })
                .collect();
            if PdhCollectQueryData(query) == 0 {
                for (reading, counter) in readings.iter_mut().zip(handles) {
                    if let Some(counter) = counter {
                        *reading = values_of(counter);
                    }
                }
            }
            PdhCloseQuery(query);
        }
        readings
    }

    /// The collected values of one counter, as bytes by instance name,
    /// lower-case.
    unsafe fn values_of(
        counter: windows_sys::Win32::System::Performance::PDH_HCOUNTER,
    ) -> HashMap<String, u64> {
        use windows_sys::Win32::System::Performance::{
            PdhGetFormattedCounterArrayW, PDH_FMT_COUNTERVALUE_ITEM_W, PDH_FMT_LARGE, PDH_MORE_DATA,
        };
        let mut values = HashMap::new();
        let mut size = 0u32;
        let mut count = 0u32;
        unsafe {
            let status = PdhGetFormattedCounterArrayW(
                counter,
                PDH_FMT_LARGE,
                &mut size,
                &mut count,
                std::ptr::null_mut(),
            );
            if status != PDH_MORE_DATA || size == 0 {
                return values;
            }
            let items =
                (size as usize).div_ceil(std::mem::size_of::<PDH_FMT_COUNTERVALUE_ITEM_W>());
            let mut buffer: Vec<PDH_FMT_COUNTERVALUE_ITEM_W> = vec![Default::default(); items];
            if PdhGetFormattedCounterArrayW(
                counter,
                PDH_FMT_LARGE,
                &mut size,
                &mut count,
                buffer.as_mut_ptr(),
            ) != 0
            {
                return values;
            }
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

    /// The counter instances of the integrated adapters.
    pub fn integrated() -> Vec<String> {
        adapters()
            .into_iter()
            .filter(|adapter| adapter.dedicated_mib < INTEGRATED_MIB)
            .map(|adapter| adapter.instance)
            .collect()
    }

    /// What one process holds through its graphics adapters now: on each,
    /// its dedicated usage, and its shared usage as an integrated adapter's
    /// memory or, on a card of its own, apart.
    pub fn graphics_of(pid: u32, integrated: &[String]) -> Adapters {
        let prefix = format!("pid_{pid}_");
        let mut readings = counters(&[
            "\\GPU Process Memory(*)\\Dedicated Usage",
            "\\GPU Process Memory(*)\\Shared Usage",
        ])
        .into_iter();
        let (dedicated, shared) = (
            readings.next().unwrap_or_default(),
            readings.next().unwrap_or_default(),
        );
        let mut graphics: Option<u64> = None;
        let mut apart = 0;
        for (instance, bytes) in &dedicated {
            if instance.starts_with(&prefix) {
                *graphics.get_or_insert(0) += bytes;
            }
        }
        for (instance, bytes) in &shared {
            let Some(adapter) = instance.strip_prefix(&prefix) else {
                continue;
            };
            if integrated.iter().any(|name| name == adapter) {
                *graphics.get_or_insert(0) += bytes;
            } else {
                apart += bytes;
            }
        }
        Adapters {
            graphics_mib: graphics.map(|bytes| bytes / MIB),
            shared_mib: apart / MIB,
        }
    }

    /// A process's working set and commit, now and at their most, which
    /// the system keeps after the process exits while a handle to it is
    /// open.
    pub(super) fn counters_of(child: &std::process::Child) -> Option<Counters> {
        use std::os::windows::io::AsRawHandle;
        use windows_sys::Win32::System::ProcessStatus::{
            K32GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS,
        };
        let mut counters: PROCESS_MEMORY_COUNTERS = unsafe { std::mem::zeroed() };
        let size = std::mem::size_of::<PROCESS_MEMORY_COUNTERS>() as u32;
        let read = unsafe { K32GetProcessMemoryInfo(child.as_raw_handle(), &mut counters, size) };
        let mib = |bytes: usize| Some(bytes as u64 / MIB);
        (read != 0).then(|| Counters {
            now: Peak {
                graphics_mib: None,
                resident_mib: mib(counters.WorkingSetSize),
                commit_mib: mib(counters.PagefileUsage),
            },
            peak: Peak {
                graphics_mib: None,
                resident_mib: mib(counters.PeakWorkingSetSize),
                commit_mib: mib(counters.PeakPagefileUsage),
            },
        })
    }

    /// What the page files may still grow by that the Server counts on, in
    /// MiB. Windows grows a page file it manages only when the commit
    /// reaches its limit, to as much as three times the RAM, on the disk
    /// that also takes downloads and outputs. So each disk's page files
    /// count their largest sizes less their sizes now, within what the disk
    /// has free beyond a tenth of its size (at most 32 GiB) kept for other
    /// files, and all of them count no more than `ram_mib`.
    pub fn page_file_growth_mib(ram_mib: u64) -> u64 {
        use windows_sys::Wdk::System::SystemInformation::NtQuerySystemInformation;
        use windows_sys::Win32::Foundation::UNICODE_STRING;
        use windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
        use windows_sys::Win32::System::SystemInformation::{GetSystemInfo, SYSTEM_INFO};

        /// `SystemPageFileInformationEx`, which lists each page file with
        /// its sizes in pages; the class is not in the public headers.
        const PAGE_FILES: i32 = 144;
        #[repr(C)]
        struct PageFile {
            next_offset: u32,
            total: u32,
            _in_use: u32,
            _peak: u32,
            name: UNICODE_STRING,
            _minimum: u32,
            maximum: u32,
        }

        let page = unsafe {
            let mut info: SYSTEM_INFO = std::mem::zeroed();
            GetSystemInfo(&mut info);
            u64::from(info.dwPageSize)
        };
        let mut buffer = vec![0u64; 1024];
        let mut length = 0u32;
        let status = unsafe {
            NtQuerySystemInformation(
                PAGE_FILES,
                buffer.as_mut_ptr().cast(),
                (buffer.len() * 8) as u32,
                &mut length,
            )
        };
        if status != 0 || length == 0 {
            return 0;
        }
        /// The free space a disk keeps for other files: a tenth of it, at
        /// most 32 GiB.
        const KEPT_SHARE: u64 = 10;
        const KEPT_MOST: u64 = 32 << 30;
        // What each disk's page files may still grow by, by the disk's root.
        let mut room: HashMap<String, u64> = HashMap::new();
        let mut offset = 0usize;
        loop {
            let entry = unsafe { &*buffer.as_ptr().cast::<u8>().add(offset).cast::<PageFile>() };
            if !entry.name.Buffer.is_null() {
                let name = String::from_utf16_lossy(unsafe {
                    std::slice::from_raw_parts(
                        entry.name.Buffer,
                        usize::from(entry.name.Length) / 2,
                    )
                });
                // The name is an NT path, `\??\C:\pagefile.sys`.
                let path = std::path::Path::new(name.trim_start_matches(r"\??\"));
                if let Some(std::path::Component::Prefix(disk)) = path.components().next() {
                    let root = format!("{}\\", disk.as_os_str().to_string_lossy());
                    *room.entry(root).or_insert(0) +=
                        u64::from(entry.maximum.saturating_sub(entry.total)) * page;
                }
            }
            if entry.next_offset == 0 {
                break;
            }
            offset += entry.next_offset as usize;
        }
        let growth: u64 = room
            .iter()
            .filter_map(|(root, room)| {
                let wide: Vec<u16> = root.encode_utf16().chain([0]).collect();
                let (mut size, mut free) = (0u64, 0u64);
                let read = unsafe {
                    GetDiskFreeSpaceExW(wide.as_ptr(), std::ptr::null_mut(), &mut size, &mut free)
                };
                let kept = (size / KEPT_SHARE).min(KEPT_MOST);
                (read != 0).then(|| (*room).min(free.saturating_sub(kept)))
            })
            .sum();
        (growth / MIB).min(ram_mib)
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

    use super::{
        runtime_view, unified, Adapters, Counters, DeviceMemory, Peak, Source, SystemMemory, MIB,
    };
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

    pub fn makes() -> Vec<&'static str> {
        [("NVIDIA", !nvidia().is_empty()), ("AMD", !amd().is_empty())]
            .into_iter()
            .filter_map(|(make, found)| found.then_some(make))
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

    pub fn integrated() -> Vec<String> {
        Vec::new()
    }

    pub fn graphics_of(_pid: u32, _integrated: &[String]) -> Adapters {
        Adapters::default()
    }

    /// A process's resident memory now and at its most, as the kernel keeps
    /// them while the process runs. Linux grants memory as it is touched,
    /// so a commit plays no part.
    pub(super) fn counters_of(child: &std::process::Child) -> Option<Counters> {
        let status = std::fs::read_to_string(format!("/proc/{}/status", child.id())).ok()?;
        let mib = |label: &str| -> Option<u64> {
            let kib: u64 = status
                .lines()
                .find_map(|line| line.strip_prefix(label))?
                .split_whitespace()
                .next()?
                .parse()
                .ok()?;
            Some(kib / 1024)
        };
        let resident = |mib: Option<u64>| Peak {
            resident_mib: mib,
            ..Peak::default()
        };
        Some(Counters {
            now: resident(mib("VmRSS:")),
            peak: resident(mib("VmHWM:")),
        })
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

    use super::{unified, Adapters, Counters, DeviceMemory, Peak, SystemMemory};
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

    pub fn integrated() -> Vec<String> {
        Vec::new()
    }

    pub fn graphics_of(_pid: u32, _integrated: &[String]) -> Adapters {
        Adapters::default()
    }

    /// macOS names no figure of one process's memory: each reading is
    /// empty.
    pub(super) fn counters_of(_child: &std::process::Child) -> Option<Counters> {
        Some(Counters {
            now: Peak::default(),
            peak: Peak::default(),
        })
    }

    /// The graphics driver ships inside macOS, whose version the report
    /// already carries.
    pub fn drivers() -> HashMap<String, String> {
        HashMap::new()
    }

    pub fn makes() -> Vec<&'static str> {
        vec!["Apple"]
    }
}
