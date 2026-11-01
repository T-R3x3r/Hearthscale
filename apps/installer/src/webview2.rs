//! The WebView2 runtime, which is this window's own runtime and therefore
//! the one thing checked before the window exists.

use std::process::Command;

use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
use winreg::RegKey;

/// The Evergreen runtime's client key, under the per-machine 32-bit view
/// and under the per-user view.
const MACHINE_KEY: &str =
    r"SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
const USER_KEY: &str =
    r"SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";

/// Microsoft's 2 MB bootstrapper, which installs the runtime from the web.
const SETUP: &str = "https://go.microsoft.com/fwlink/p/?LinkId=2124703";

pub fn present() -> bool {
    version(HKEY_LOCAL_MACHINE, MACHINE_KEY) || version(HKEY_CURRENT_USER, USER_KEY)
}

/// The `pv` value of a client key. A runtime that was removed leaves the
/// key behind with the version `0.0.0.0`.
fn version(root: isize, path: &str) -> bool {
    RegKey::predef(root)
        .open_subkey(path)
        .ok()
        .and_then(|key| key.get_value::<String, _>("pv").ok())
        .is_some_and(|pv| !pv.is_empty() && pv != "0.0.0.0")
}

/// Runs Microsoft's bootstrapper, once its signature is checked, and
/// returns once the runtime is installed. The bootstrapper is deleted
/// after its run, so the next start downloads it again.
pub fn install() -> Result<(), String> {
    let setup = std::env::temp_dir().join("MicrosoftEdgeWebview2Setup.exe");
    crate::net::download(SETUP, &setup, |_, _| {})?;
    let status = crate::signature::microsoft(&setup)
        .map_err(|e| format!("its installer was deleted because {e}"))
        .and_then(|_held| {
            Command::new(&setup)
                .args(["/silent", "/install"])
                .status()
                .map_err(|e| e.to_string())
        });
    let _ = std::fs::remove_file(&setup);
    let status = status?;
    if !status.success() {
        return Err(format!("the runtime installer exited with {status}"));
    }
    Ok(())
}
