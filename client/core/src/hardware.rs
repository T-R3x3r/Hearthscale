//! What this machine is, in the shape `device.hello` needs.
//!
//! The broker validates the result against `hardwareInfoSchema`, so a probe
//! that cannot answer must fail rather than guess: a zero `memoryBytes` is
//! rejected by the schema (`.positive()`) and would take the whole connection
//! down at hello time, which is a confusing place to discover it.

use crate::protocol::{HardwareInfo, Platform};

#[derive(Debug, thiserror::Error)]
pub enum HardwareError {
    #[error("hardware probe {name} failed: {source}")]
    Probe { name: &'static str, source: std::io::Error },
    #[error("hardware probe {name} returned something unusable: {detail}")]
    Unusable { name: &'static str, detail: String },
    #[error("hardware detection is not implemented for this platform")]
    UnsupportedPlatform,
}

/// How much of a shared memory pool a model may plan on. The OS, apps and KV
/// cache live there too, so recommending against the full sticker number
/// over-promises by exactly the OS's share; three quarters tracks Metal's
/// practical wired limit closely enough for tier boundaries.
///
/// The answer for every machine without a dedicated card — a Mac's unified
/// memory, or a Windows box running on the CPU.
fn shared_pool_share(memory_bytes: u64) -> u64 {
    memory_bytes / 4 * 3
}

/// A dedicated adapter smaller than this is an iGPU carve-out, not a card —
/// inference there runs from system memory, so the shared-pool path answers.
#[cfg(windows)]
const MIN_CREDIBLE_VRAM: u64 = 4 * 1024 * 1024 * 1024;

/// Detecting the host. A trait so the daemon's tests can describe a machine
/// rather than run on one.
pub trait HardwareProbe: Send + Sync {
    fn probe(&self) -> Result<HardwareInfo, HardwareError>;
    /// Default `deviceName` for pairing — the user can rename it in the web
    /// app afterwards, which is why a rough answer is fine here.
    fn suggested_device_name(&self) -> Option<String>;
    /// Memory actually available to hold a model — what the catalog's
    /// `minMemoryBytes` tiers are written against. Dedicated VRAM on a
    /// Windows machine with a real GPU (the weights must fit the card, and
    /// system RAM says nothing about that); a conservative share of
    /// unified/system memory everywhere else.
    fn inference_memory_bytes(&self) -> Result<u64, HardwareError>;
}

/// The real one: Apple's `sysctl` interface.
#[derive(Debug, Default, Clone, Copy)]
pub struct SysctlProbe;

impl HardwareProbe for SysctlProbe {
    fn probe(&self) -> Result<HardwareInfo, HardwareError> {
        #[cfg(target_os = "macos")]
        {
            // "Apple M4", or an Intel brand string on the older machines we
            // still connect (Metal support is what varies, not this call).
            let chip = sysctl::string("machdep.cpu.brand_string")?;
            let memory_bytes = sysctl::u64_value("hw.memsize")?;

            if memory_bytes == 0 {
                return Err(HardwareError::Unusable {
                    name: "hw.memsize",
                    detail: "reported zero bytes of memory".into(),
                });
            }

            Ok(HardwareInfo { platform: Platform::Macos, chip, memory_bytes })
        }

        #[cfg(not(target_os = "macos"))]
        {
            Err(HardwareError::UnsupportedPlatform)
        }
    }

    fn suggested_device_name(&self) -> Option<String> {
        #[cfg(target_os = "macos")]
        {
            // `kern.hostname` is "andreas-mac.local" where the Sharing pane
            // says "Andreas' Mac". Close enough to recognise, and the rename
            // control in the web app exists precisely for this.
            let hostname = sysctl::string("kern.hostname").ok()?;
            let trimmed = hostname.trim_end_matches(".local").trim();
            (!trimmed.is_empty()).then(|| trimmed.to_owned())
        }

        #[cfg(not(target_os = "macos"))]
        {
            None
        }
    }

    fn inference_memory_bytes(&self) -> Result<u64, HardwareError> {
        // Unified memory: the GPU sees all of it, but so does everything else.
        Ok(shared_pool_share(self.probe()?.memory_bytes))
    }
}

/// The real one on Windows: the registry for the CPU name, kernel32 for the
/// rest. No WMI — COM is a heavy dependency for three values the OS hands out
/// through flat calls.
#[derive(Debug, Default, Clone, Copy)]
pub struct WindowsProbe;

#[cfg(windows)]
impl HardwareProbe for WindowsProbe {
    fn probe(&self) -> Result<HardwareInfo, HardwareError> {
        // e.g. "AMD Ryzen 7 7800X3D 8-Core Processor" — the same field the
        // Settings app shows.
        let chip = windows_probe::cpu_name()?;
        let memory_bytes = windows_probe::physical_memory_bytes()?;

        if memory_bytes == 0 {
            return Err(HardwareError::Unusable {
                name: "physical memory",
                detail: "reported zero bytes of memory".into(),
            });
        }

        Ok(HardwareInfo { platform: Platform::Windows, chip, memory_bytes })
    }

    fn suggested_device_name(&self) -> Option<String> {
        windows_probe::computer_name()
    }

    /// VRAM first: on a discrete-GPU box the weights load into the card, and
    /// a 10 GB RTX 3080 in a 34 GB machine is a 10 GB machine for this
    /// purpose. No credible card → CPU (or shared-memory iGPU) inference from
    /// system RAM, with the same conservative share as unified memory.
    fn inference_memory_bytes(&self) -> Result<u64, HardwareError> {
        if let Some(vram) = crate::engine::backend::max_dedicated_vram_bytes() {
            if vram >= MIN_CREDIBLE_VRAM {
                return Ok(vram);
            }
        }
        Ok(shared_pool_share(self.probe()?.memory_bytes))
    }
}

#[cfg(not(windows))]
impl HardwareProbe for WindowsProbe {
    fn probe(&self) -> Result<HardwareInfo, HardwareError> {
        Err(HardwareError::UnsupportedPlatform)
    }

    fn suggested_device_name(&self) -> Option<String> {
        None
    }

    fn inference_memory_bytes(&self) -> Result<u64, HardwareError> {
        Err(HardwareError::UnsupportedPlatform)
    }
}

/// The platform's real probe: `sysctl` on macOS, registry + kernel32 on
/// Windows. The one place the choice is made, shared by `hearthd` and the
/// shell.
pub fn system_probe() -> std::sync::Arc<dyn HardwareProbe> {
    #[cfg(windows)]
    {
        std::sync::Arc::new(WindowsProbe)
    }
    #[cfg(not(windows))]
    {
        std::sync::Arc::new(SysctlProbe)
    }
}

/// A probe that reports whatever it was told to. Tests only.
#[derive(Debug, Clone)]
pub struct FixedProbe {
    pub info: HardwareInfo,
    pub name: Option<String>,
    /// `None` derives the unified-memory share, like the real Mac probe.
    pub inference_memory_bytes: Option<u64>,
}

impl FixedProbe {
    pub fn with_memory(memory_bytes: u64) -> Self {
        Self {
            info: HardwareInfo {
                platform: Platform::Macos,
                chip: "Apple M-test".into(),
                memory_bytes,
            },
            name: Some("Test Mac".into()),
            inference_memory_bytes: None,
        }
    }
}

impl HardwareProbe for FixedProbe {
    fn probe(&self) -> Result<HardwareInfo, HardwareError> {
        Ok(self.info.clone())
    }

    fn suggested_device_name(&self) -> Option<String> {
        self.name.clone()
    }

    fn inference_memory_bytes(&self) -> Result<u64, HardwareError> {
        Ok(self.inference_memory_bytes.unwrap_or_else(|| shared_pool_share(self.info.memory_bytes)))
    }
}

#[cfg(target_os = "macos")]
mod sysctl {
    use super::HardwareError;
    use std::ffi::CString;

    /// Two calls: the first sizes the buffer, the second fills it. Doing it in
    /// one with a fixed buffer is how you truncate a brand string on some
    /// future chip with a longer name.
    pub fn string(name: &'static str) -> Result<String, HardwareError> {
        let c_name = CString::new(name)
            .map_err(|_| HardwareError::Unusable { name, detail: "name contained a NUL".into() })?;

        let mut size: libc::size_t = 0;
        // SAFETY: `c_name` is a valid NUL-terminated string, and passing a null
        // output pointer with a valid size pointer is the documented way to ask
        // sysctlbyname for the length.
        let rc = unsafe {
            libc::sysctlbyname(
                c_name.as_ptr(),
                std::ptr::null_mut(),
                &mut size,
                std::ptr::null_mut(),
                0,
            )
        };
        if rc != 0 {
            return Err(HardwareError::Probe { name, source: std::io::Error::last_os_error() });
        }

        let mut buffer = vec![0u8; size];
        // SAFETY: `buffer` has exactly `size` bytes, which is what the sizing
        // call above asked for.
        let rc = unsafe {
            libc::sysctlbyname(
                c_name.as_ptr(),
                buffer.as_mut_ptr().cast(),
                &mut size,
                std::ptr::null_mut(),
                0,
            )
        };
        if rc != 0 {
            return Err(HardwareError::Probe { name, source: std::io::Error::last_os_error() });
        }

        // The value is NUL-terminated inside the buffer.
        let end = buffer.iter().position(|&b| b == 0).unwrap_or(buffer.len());
        String::from_utf8(buffer[..end].to_vec())
            .map(|s| s.trim().to_owned())
            .map_err(|err| HardwareError::Unusable { name, detail: err.to_string() })
    }

    pub fn u64_value(name: &'static str) -> Result<u64, HardwareError> {
        let c_name = CString::new(name)
            .map_err(|_| HardwareError::Unusable { name, detail: "name contained a NUL".into() })?;

        let mut value: u64 = 0;
        let mut size = std::mem::size_of::<u64>() as libc::size_t;
        // SAFETY: the output buffer is a u64 and `size` says so; sysctl writes
        // at most that many bytes.
        let rc = unsafe {
            libc::sysctlbyname(
                c_name.as_ptr(),
                std::ptr::addr_of_mut!(value).cast(),
                &mut size,
                std::ptr::null_mut(),
                0,
            )
        };
        if rc != 0 {
            return Err(HardwareError::Probe { name, source: std::io::Error::last_os_error() });
        }
        Ok(value)
    }
}

#[cfg(windows)]
mod windows_probe {
    use super::HardwareError;

    /// UTF-16 with the terminating NUL.
    fn wide(value: &str) -> Vec<u16> {
        value.encode_utf16().chain(std::iter::once(0)).collect()
    }

    /// `ProcessorNameString` from the registry — the canonical marketing name,
    /// present since NT and populated for every vendor.
    pub fn cpu_name() -> Result<String, HardwareError> {
        use windows_sys::Win32::System::Registry::{
            RegGetValueW, HKEY_LOCAL_MACHINE, RRF_RT_REG_SZ,
        };

        const NAME: &str = "ProcessorNameString";
        let subkey = wide("HARDWARE\\DESCRIPTION\\System\\CentralProcessor\\0");
        let value = wide(NAME);

        // Two calls: the first sizes the buffer, the second fills it — same
        // discipline as the sysctl module, for the same truncation reason.
        let mut size: u32 = 0;
        // SAFETY: both name buffers are NUL-terminated and outlive the call;
        // a null output pointer with a valid size pointer asks for the length.
        let rc = unsafe {
            RegGetValueW(
                HKEY_LOCAL_MACHINE,
                subkey.as_ptr(),
                value.as_ptr(),
                RRF_RT_REG_SZ,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                &mut size,
            )
        };
        if rc != 0 {
            return Err(HardwareError::Probe {
                name: NAME,
                source: std::io::Error::from_raw_os_error(rc as i32),
            });
        }

        let mut buffer = vec![0u16; size.div_ceil(2) as usize];
        let mut written = (buffer.len() * 2) as u32;
        // SAFETY: `buffer` holds exactly the bytes the sizing call asked for.
        let rc = unsafe {
            RegGetValueW(
                HKEY_LOCAL_MACHINE,
                subkey.as_ptr(),
                value.as_ptr(),
                RRF_RT_REG_SZ,
                std::ptr::null_mut(),
                buffer.as_mut_ptr().cast(),
                &mut written,
            )
        };
        if rc != 0 {
            return Err(HardwareError::Probe {
                name: NAME,
                source: std::io::Error::from_raw_os_error(rc as i32),
            });
        }

        let end = buffer.iter().position(|&c| c == 0).unwrap_or(buffer.len());
        Ok(String::from_utf16_lossy(&buffer[..end]).trim().to_owned())
    }

    /// Sticker RAM, which is what the catalog's memory tiers are written
    /// against. Falls back to the amount the OS can see, which differs only
    /// by carve-outs like integrated-GPU reservations.
    pub fn physical_memory_bytes() -> Result<u64, HardwareError> {
        use windows_sys::Win32::System::SystemInformation::{
            GetPhysicallyInstalledSystemMemory, GlobalMemoryStatusEx, MEMORYSTATUSEX,
        };

        let mut kilobytes: u64 = 0;
        // SAFETY: the output pointer is a valid u64.
        if unsafe { GetPhysicallyInstalledSystemMemory(&mut kilobytes) } != 0 && kilobytes > 0 {
            return Ok(kilobytes * 1024);
        }

        // SMBIOS data can be malformed on some boards; the API then fails and
        // this answers instead.
        let mut status: MEMORYSTATUSEX = unsafe { std::mem::zeroed() };
        status.dwLength = std::mem::size_of::<MEMORYSTATUSEX>() as u32;
        // SAFETY: `status` is a properly sized MEMORYSTATUSEX with dwLength set.
        if unsafe { GlobalMemoryStatusEx(&mut status) } == 0 {
            return Err(HardwareError::Probe {
                name: "GlobalMemoryStatusEx",
                source: std::io::Error::last_os_error(),
            });
        }
        Ok(status.ullTotalPhys)
    }

    /// The machine's hostname — "DESKTOP-ABC123" or whatever the user renamed
    /// it to. The rename control in the web app exists for the rest.
    pub fn computer_name() -> Option<String> {
        use windows_sys::Win32::System::SystemInformation::{
            ComputerNameDnsHostname, GetComputerNameExW,
        };

        let mut buffer = [0u16; 256];
        let mut len = buffer.len() as u32;
        // SAFETY: `buffer` is a valid output buffer and `len` names its size.
        let ok =
            unsafe { GetComputerNameExW(ComputerNameDnsHostname, buffer.as_mut_ptr(), &mut len) };
        if ok == 0 {
            return None;
        }
        let name = String::from_utf16_lossy(&buffer[..len as usize]);
        let trimmed = name.trim();
        (!trimmed.is_empty()).then(|| trimmed.to_owned())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const GIB: u64 = 1024 * 1024 * 1024;

    /// The share is a product decision with teeth: it decides which catalog
    /// tier a machine lands in, so the arithmetic is pinned rather than left
    /// to drift. A 16 GB Mac plans on 12 GB, which clears the 7B floor but
    /// not the 14B's.
    #[test]
    fn a_shared_pool_only_promises_three_quarters() {
        assert_eq!(shared_pool_share(16 * GIB), 12 * GIB);
        assert_eq!(shared_pool_share(8 * GIB), 6 * GIB);
        assert_eq!(shared_pool_share(0), 0);
    }

    /// The real machine this was written for: a 34 GB box whose 10 GB card is
    /// the number that matters. `FixedProbe` stands in for the DXGI read,
    /// which needs hardware.
    #[test]
    fn a_dedicated_card_overrides_a_much_larger_system_pool() {
        let mut probe = FixedProbe::with_memory(34 * GIB);
        probe.inference_memory_bytes = Some(10 * GIB);

        assert_eq!(probe.probe().unwrap().memory_bytes, 34 * GIB, "the card is still shown");
        assert_eq!(probe.inference_memory_bytes().unwrap(), 10 * GIB, "but sizing uses the card");
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn describes_the_host_in_a_shape_the_broker_accepts() {
        let info = SysctlProbe.probe().expect("macOS always answers these sysctls");

        assert_eq!(info.platform, Platform::Macos);
        assert!(
            !info.chip.is_empty(),
            "chip must be non-empty: hardwareInfoSchema requires min(1)"
        );
        // Nothing that can run llama.cpp has under 1 GiB; a smaller answer
        // means we read the wrong sysctl, not that the Mac is tiny.
        assert!(info.memory_bytes > 1 << 30, "implausible memory: {}", info.memory_bytes);
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn suggests_a_device_name() {
        let name = SysctlProbe.suggested_device_name();
        assert!(name.is_some_and(|n| !n.is_empty()));
    }

    #[test]
    fn fixed_probe_reports_what_it_was_given() {
        let probe = FixedProbe::with_memory(16 * 1024 * 1024 * 1024);
        assert_eq!(probe.probe().unwrap().memory_bytes, 17_179_869_184);
    }

    /// The twin of the macOS host test: the shape the broker accepts, from
    /// the real machine this suite runs on.
    #[cfg(windows)]
    #[test]
    fn describes_the_windows_host_in_a_shape_the_broker_accepts() {
        let info = WindowsProbe.probe().expect("Windows always answers these probes");

        assert_eq!(info.platform, Platform::Windows);
        assert!(
            !info.chip.is_empty(),
            "chip must be non-empty: hardwareInfoSchema requires min(1)"
        );
        // Nothing that can run llama.cpp has under 1 GiB; a smaller answer
        // means we read the wrong counter, not that the PC is tiny.
        assert!(info.memory_bytes > 1 << 30, "implausible memory: {}", info.memory_bytes);
    }

    #[cfg(windows)]
    #[test]
    fn suggests_a_windows_device_name() {
        let name = WindowsProbe.suggested_device_name();
        assert!(name.is_some_and(|n| !n.is_empty()));
    }
}
