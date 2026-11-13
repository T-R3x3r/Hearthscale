//! What the fence shares on Linux and macOS. A run starts with only the
//! variables a program needs to run, so no token of the daemon's environment
//! reaches it.

use std::ffi::{OsStr, OsString};
use std::os::unix::fs::{MetadataExt, PermissionsExt};
use std::path::{Path, PathBuf};

use crate::proxy::ProxyPass;
use crate::runs::before;
use indexmap::IndexMap;

/// The variables of the daemon's environment a fenced command starts
/// with: where its programs are, and its locale and time zone.
const PASSED: [&str; 4] = ["PATH", "LANG", "LANGUAGE", "TZ"];

fn uid() -> u32 {
    // SAFETY: getuid takes nothing and cannot fail.
    unsafe { libc::getuid() }
}

/// The name of the fence's temp folder: one per user, because the
/// system's temp folder is shared by every user of the computer.
pub fn temp_name() -> String {
    format!("hearthscale-sandbox-{}", uid())
}

/// Keeps the fence's temp folder to this user alone, or says why it
/// cannot: a folder of that name that another user made, or a link, is
/// never used.
pub(crate) fn hold_temp(dir: &Path) -> Result<(), String> {
    let found = std::fs::symlink_metadata(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    if !found.is_dir() || found.uid() != uid() {
        return Err(format!("{} belongs to another user", dir.display()));
    }
    std::fs::set_permissions(dir, std::fs::Permissions::from_mode(0o700))
        .map_err(|e| format!("{}: {e}", dir.display()))
}

/// The variables a fenced command starts with: the daemon's path with
/// `first` before it, its locale and time zone, the caller's, then its own
/// folder as its home and its temp, and the proxy addresses with its
/// credential.
pub(crate) fn environment(
    own: &Path,
    pass: &ProxyPass,
    env: &[(String, String)],
    first: &[PathBuf],
) -> Vec<(OsString, OsString)> {
    let mut all: IndexMap<OsString, OsString> = std::env::vars_os()
        .filter(|(key, _)| {
            let key = key.to_string_lossy();
            PASSED.contains(&key.as_ref()) || key.starts_with("LC_")
        })
        .collect();
    for (key, value) in env {
        all.insert(key.into(), value.into());
    }
    let path = all
        .get(OsStr::new("PATH"))
        .map(|p| p.to_string_lossy().into_owned());
    all.insert(
        "PATH".into(),
        before(first, path.unwrap_or_default()).into(),
    );
    for (key, value) in [
        ("HOME", own.as_os_str().to_os_string()),
        ("TMPDIR", own.as_os_str().to_os_string()),
        ("HTTP_PROXY", pass.http.clone().into()),
        ("HTTPS_PROXY", pass.http.clone().into()),
        ("http_proxy", pass.http.clone().into()),
        ("https_proxy", pass.http.clone().into()),
        ("ALL_PROXY", pass.socks.clone().into()),
        ("all_proxy", pass.socks.clone().into()),
        (
            "GIT_CONFIG_PARAMETERS",
            "'http.proxyAuthMethod=basic' 'safe.directory=*'".into(),
        ),
    ] {
        all.insert(key.into(), value);
    }
    all.into_iter().collect()
}
