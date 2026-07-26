//! The macOS idle-sleep assertion.
//!
//! `PreventUserIdleSystemSleep` lets the display dim and sleep normally. It
//! only keeps the machine available for remote requests while Hearth is
//! actively preparing, connecting or serving; lid close, manual sleep and
//! system safety conditions still win.

use std::fmt;

#[derive(Debug)]
pub enum PowerError {
    #[cfg(target_os = "macos")]
    IoKit(i32),
    #[cfg(not(target_os = "macos"))]
    UnsupportedPlatform,
}

impl fmt::Display for PowerError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            #[cfg(target_os = "macos")]
            Self::IoKit(code) => write!(formatter, "IOKit returned 0x{code:08x}"),
            #[cfg(not(target_os = "macos"))]
            Self::UnsupportedPlatform => write!(formatter, "sleep assertions require macOS"),
        }
    }
}

impl std::error::Error for PowerError {}

#[derive(Debug, Default)]
pub struct SleepAssertion {
    id: Option<u32>,
}

impl SleepAssertion {
    pub fn set_enabled(&mut self, enabled: bool) -> Result<(), PowerError> {
        match (enabled, self.id) {
            (true, None) => self.id = Some(platform::acquire()?),
            (false, Some(id)) => {
                // Retain the id on failure so Drop gets one more chance to
                // release it. A valid assertion should never fail here.
                platform::release(id)?;
                self.id = None;
            }
            _ => {}
        }
        Ok(())
    }

    /// Whether IOKit is actually holding an assertion right now — not whether
    /// one was asked for. The menu needs the difference: a checked item over a
    /// failed `IOPMAssertionCreateWithName` tells the user their Mac is being
    /// kept available when it is not.
    pub fn is_active(&self) -> bool {
        self.id.is_some()
    }
}

impl Drop for SleepAssertion {
    fn drop(&mut self) {
        if let Some(id) = self.id.take() {
            if let Err(error) = platform::release(id) {
                tracing::warn!(%error, "could not release the idle-sleep assertion");
            }
        }
    }
}

#[cfg(target_os = "macos")]
mod platform {
    use core_foundation::base::TCFType;
    use core_foundation::string::{CFString, CFStringRef};

    use super::PowerError;

    const ASSERTION_ON: u32 = 255;
    const SUCCESS: i32 = 0;

    #[link(name = "IOKit", kind = "framework")]
    extern "C" {
        fn IOPMAssertionCreateWithName(
            assertion_type: CFStringRef,
            assertion_level: u32,
            assertion_name: CFStringRef,
            assertion_id: *mut u32,
        ) -> i32;
        fn IOPMAssertionRelease(assertion_id: u32) -> i32;
    }

    pub fn acquire() -> Result<u32, PowerError> {
        let assertion_type = CFString::new("PreventUserIdleSystemSleep");
        let reason = CFString::new("Hearth is keeping this Mac available for remote requests");
        let mut id = 0;
        // SAFETY: both CFStrings remain alive for the call and `id` points to
        // writable storage. IOPMAssertionCreateWithName retains what it needs.
        let result = unsafe {
            IOPMAssertionCreateWithName(
                assertion_type.as_concrete_TypeRef(),
                ASSERTION_ON,
                reason.as_concrete_TypeRef(),
                &mut id,
            )
        };
        if result == SUCCESS {
            Ok(id)
        } else {
            Err(PowerError::IoKit(result))
        }
    }

    pub fn release(id: u32) -> Result<(), PowerError> {
        // SAFETY: `id` came from a successful IOPMAssertionCreateWithName call
        // and SleepAssertion releases it at most once after success.
        let result = unsafe { IOPMAssertionRelease(id) };
        if result == SUCCESS {
            Ok(())
        } else {
            Err(PowerError::IoKit(result))
        }
    }
}

#[cfg(not(target_os = "macos"))]
mod platform {
    use super::PowerError;

    pub fn acquire() -> Result<u32, PowerError> {
        Err(PowerError::UnsupportedPlatform)
    }

    pub fn release(_id: u32) -> Result<(), PowerError> {
        Err(PowerError::UnsupportedPlatform)
    }
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::*;

    #[test]
    fn assertion_is_idempotent_and_releasable() {
        let mut assertion = SleepAssertion::default();
        assertion.set_enabled(true).unwrap();
        assertion.set_enabled(true).unwrap();
        assert!(assertion.is_active());

        assertion.set_enabled(false).unwrap();
        assertion.set_enabled(false).unwrap();
        assert!(!assertion.is_active());
    }
}
