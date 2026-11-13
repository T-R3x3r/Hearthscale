//! Whether the device saves power now: Windows' battery saver, or on
//! Linux the low-power platform profile that a power-saver mode sets.

#[cfg(windows)]
pub(crate) fn saving() -> bool {
    use windows_sys::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
    let mut status: SYSTEM_POWER_STATUS = unsafe { std::mem::zeroed() };
    unsafe { GetSystemPowerStatus(&mut status) != 0 && status.SystemStatusFlag == 1 }
}

#[cfg(target_os = "linux")]
pub(crate) fn saving() -> bool {
    std::fs::read_to_string("/sys/firmware/acpi/platform_profile")
        .is_ok_and(|profile| profile.trim() == "low-power")
}

#[cfg(not(any(windows, target_os = "linux")))]
pub(crate) fn saving() -> bool {
    false
}
