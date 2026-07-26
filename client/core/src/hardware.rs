//! What this machine is, in the shape `device.hello` needs.
//!
//! The broker validates the result against `hardwareInfoSchema`, so a probe
//! that cannot answer must fail rather than guess: a zero `memoryBytes` is
//! rejected by the schema (`.positive()`) and would take the whole connection
//! down at hello time, which is a confusing place to discover it.

use crate::protocol::{HardwareInfo, Platform};

#[derive(Debug, thiserror::Error)]
pub enum HardwareError {
    #[error("sysctl {name} failed: {source}")]
    Sysctl { name: &'static str, source: std::io::Error },
    #[error("sysctl {name} returned something unusable: {detail}")]
    Unusable { name: &'static str, detail: String },
    #[error("hardware detection is only implemented for macOS")]
    UnsupportedPlatform,
}

/// Detecting the host. A trait so the daemon's tests can describe a machine
/// rather than run on one.
pub trait HardwareProbe: Send + Sync {
    fn probe(&self) -> Result<HardwareInfo, HardwareError>;
    /// Default `deviceName` for pairing — the user can rename it in the web
    /// app afterwards, which is why a rough answer is fine here.
    fn suggested_device_name(&self) -> Option<String>;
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
}

/// A probe that reports whatever it was told to. Tests only.
#[derive(Debug, Clone)]
pub struct FixedProbe {
    pub info: HardwareInfo,
    pub name: Option<String>,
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
            return Err(HardwareError::Sysctl { name, source: std::io::Error::last_os_error() });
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
            return Err(HardwareError::Sysctl { name, source: std::io::Error::last_os_error() });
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
            return Err(HardwareError::Sysctl { name, source: std::io::Error::last_os_error() });
        }
        Ok(value)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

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
}
