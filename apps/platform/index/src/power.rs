//! Why the device's power keeps the queues waiting now: the device runs on
//! its battery, or it saves power on mains. Windows states both through
//! its power status. On Linux a system battery that discharges means the
//! device runs on it, and the low-power platform profile that a
//! power-saver mode sets means it saves power.

use contract::index::IndexPause;

#[cfg(windows)]
pub(crate) fn pause() -> Option<IndexPause> {
    use windows_sys::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
    let mut status: SYSTEM_POWER_STATUS = unsafe { std::mem::zeroed() };
    if unsafe { GetSystemPowerStatus(&mut status) } == 0 {
        return None;
    }
    if status.ACLineStatus == 0 {
        Some(IndexPause::Battery)
    } else if status.SystemStatusFlag == 1 {
        Some(IndexPause::BatterySaver)
    } else {
        None
    }
}

#[cfg(target_os = "linux")]
pub(crate) fn pause() -> Option<IndexPause> {
    let read = |path: &std::path::Path| std::fs::read_to_string(path).unwrap_or_default();
    let discharging = std::fs::read_dir("/sys/class/power_supply").is_ok_and(|supplies| {
        supplies.flatten().any(|supply| {
            let at = supply.path();
            read(&at.join("type")).trim() == "Battery"
                && read(&at.join("scope")).trim() != "Device"
                && read(&at.join("status")).trim() == "Discharging"
        })
    });
    if discharging {
        Some(IndexPause::Battery)
    } else if read(std::path::Path::new("/sys/firmware/acpi/platform_profile")).trim()
        == "low-power"
    {
        Some(IndexPause::BatterySaver)
    } else {
        None
    }
}

#[cfg(not(any(windows, target_os = "linux")))]
pub(crate) fn pause() -> Option<IndexPause> {
    None
}
