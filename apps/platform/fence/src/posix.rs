//! What the fence shares on Linux and macOS. A run starts with only the
//! variables a program needs to run, so no token of the daemon's environment
//! reaches it.

use std::ffi::{CStr, CString, OsStr, OsString};
use std::os::unix::fs::{MetadataExt, PermissionsExt};
use std::path::{Path, PathBuf};

use crate::Words;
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

/// What the C library says of an errno under a locale; none for a locale
/// the system does not have.
fn strerror_in(locale: &str, errnum: libc::c_int) -> Option<String> {
    let name = CString::new(locale).ok()?;
    let mut words = [0 as libc::c_char; 256];
    // SAFETY: the locale is made, used by this thread alone while the thread's
    // own locale is set aside, and freed once that is back; the buffer
    // outlives the call, which writes at most its length.
    unsafe {
        let wanted = libc::newlocale(libc::LC_ALL_MASK, name.as_ptr(), std::ptr::null_mut());
        if wanted.is_null() {
            return None;
        }
        let own = libc::uselocale(wanted);
        let done = libc::strerror_r(errnum, words.as_mut_ptr(), words.len());
        libc::uselocale(own);
        libc::freelocale(wanted);
        (done == 0).then(|| {
            CStr::from_ptr(words.as_ptr())
                .to_string_lossy()
                .into_owned()
        })
    }
}

/// What the C library says of a refused access, in the C locale that most
/// programs keep and in the locale the command's environment names, and the
/// code Rust prints with it, `(os error 13)`. A read-only file system
/// refuses only a write.
pub(crate) fn refusal_words(env: &[(OsString, OsString)]) -> Words {
    let variable = |key: &str| {
        env.iter()
            .find(|(name, _)| name == key)
            .map(|(_, value)| value.to_string_lossy().into_owned())
            .filter(|value| !value.is_empty())
    };
    let named = variable("LC_ALL")
        .or_else(|| variable("LC_MESSAGES"))
        .or_else(|| variable("LANG"));
    let locales: Vec<&str> = std::iter::once("C").chain(named.as_deref()).collect();
    let said = |errnum: libc::c_int| -> Vec<String> {
        locales
            .iter()
            .filter_map(|locale| strerror_in(locale, errnum))
            .collect()
    };
    Words {
        refused: [libc::EACCES, libc::EPERM]
            .into_iter()
            .flat_map(said)
            .collect(),
        refused_write: said(libc::EROFS),
        codes: format!(r"\bos error\s+(?:{}|{})\b", libc::EACCES, libc::EPERM),
        write_codes: format!(r"\bos error\s+{}\b", libc::EROFS),
        is_directory: said(libc::EISDIR),
    }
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
