//! Keep the tray icon out of the overflow on Windows 11.
//!
//! Whether a tray icon sits in the visible taskbar corner (like OneDrive's)
//! or behind the `^` chevron is the **user's setting**; there is no
//! documented API for an app to promote itself. Windows 11 does, however,
//! back the setting with a plain per-user registry value —
//! `HKCU\Control Panel\NotifyIconSettings\<id>\IsPromoted` — which Explorer
//! honours live, and which plenty of first-party software writes.
//!
//! The contract here is deliberately one-shot and deferential: the value is
//! written only when it does **not exist yet** (Explorer creates the key the
//! first time the icon registers, with no `IsPromoted` value). Once anything
//! — the user, or this code — has set it either way, it is never touched
//! again, so hiding Hearth by hand sticks. Windows 10 has no per-icon
//! writable equivalent; the key is simply absent and this becomes a no-op.

#![cfg(windows)]

use std::time::Duration;

/// Try for a few seconds after the tray icon is created: Explorer writes the
/// `NotifyIconSettings` entry asynchronously on first registration, so the
/// key may not exist on the very first look.
pub fn spawn() {
    tauri::async_runtime::spawn(async {
        for _ in 0..10 {
            match promote_own_icon() {
                Ok(true) => return,
                Ok(false) => tokio::time::sleep(Duration::from_secs(1)).await,
                Err(error) => {
                    tracing::debug!(%error, "tray promotion skipped");
                    return;
                }
            }
        }
        tracing::debug!("tray icon entry never appeared; leaving promotion to the user");
    });
}

/// Find this executable's icon entry and promote it if the user has not yet
/// expressed a preference. `Ok(true)` means done (promoted, or deliberately
/// left alone); `Ok(false)` means the entry does not exist yet.
fn promote_own_icon() -> std::io::Result<bool> {
    use windows_sys::Win32::System::Registry::{
        RegCloseKey, RegEnumKeyExW, RegGetValueW, RegOpenKeyExW, RegSetKeyValueW, HKEY,
        HKEY_CURRENT_USER, KEY_READ, REG_DWORD, RRF_RT_REG_DWORD, RRF_RT_REG_SZ,
    };

    let exe = std::env::current_exe()?;
    let exe = exe.to_string_lossy().to_lowercase();

    let root = wide("Control Panel\\NotifyIconSettings");
    let mut key: HKEY = std::ptr::null_mut();
    // SAFETY: plain Win32 registry calls; every opened key is closed below.
    unsafe {
        let rc = RegOpenKeyExW(HKEY_CURRENT_USER, root.as_ptr(), 0, KEY_READ, &mut key);
        if rc != 0 {
            // Windows 10, or a build without the key: nothing to do, ever.
            return Err(std::io::Error::from_raw_os_error(rc as i32));
        }

        let mut index = 0u32;
        loop {
            let mut name = [0u16; 256];
            let mut len = name.len() as u32;
            if RegEnumKeyExW(
                key,
                index,
                name.as_mut_ptr(),
                &mut len,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
            ) != 0
            {
                break; // no more entries
            }
            index += 1;

            let sub = String::from_utf16_lossy(&name[..len as usize]);
            let sub_path = wide(&format!("Control Panel\\NotifyIconSettings\\{sub}"));

            // Whose icon is this?
            let value = wide("ExecutablePath");
            let mut buffer = [0u16; 1024];
            let mut size = (buffer.len() * 2) as u32;
            if RegGetValueW(
                HKEY_CURRENT_USER,
                sub_path.as_ptr(),
                value.as_ptr(),
                RRF_RT_REG_SZ,
                std::ptr::null_mut(),
                buffer.as_mut_ptr().cast(),
                &mut size,
            ) != 0
            {
                continue;
            }
            let end = buffer.iter().position(|&c| c == 0).unwrap_or(buffer.len());
            let path = String::from_utf16_lossy(&buffer[..end]).to_lowercase();
            if path != exe {
                continue;
            }

            // Ours. Respect an existing choice, whoever made it.
            let promoted = wide("IsPromoted");
            let mut existing: u32 = 0;
            let mut existing_size = std::mem::size_of::<u32>() as u32;
            let has_value = RegGetValueW(
                HKEY_CURRENT_USER,
                sub_path.as_ptr(),
                promoted.as_ptr(),
                RRF_RT_REG_DWORD,
                std::ptr::null_mut(),
                std::ptr::addr_of_mut!(existing).cast(),
                &mut existing_size,
            ) == 0;

            if !has_value {
                let one: u32 = 1;
                let rc = RegSetKeyValueW(
                    HKEY_CURRENT_USER,
                    sub_path.as_ptr(),
                    promoted.as_ptr(),
                    REG_DWORD,
                    std::ptr::addr_of!(one).cast(),
                    std::mem::size_of::<u32>() as u32,
                );
                if rc == 0 {
                    tracing::info!("tray icon promoted to the visible taskbar corner");
                }
            }

            RegCloseKey(key);
            return Ok(true);
        }

        RegCloseKey(key);
    }
    Ok(false)
}

fn wide(value: &str) -> Vec<u16> {
    value.encode_utf16().chain(std::iter::once(0)).collect()
}
