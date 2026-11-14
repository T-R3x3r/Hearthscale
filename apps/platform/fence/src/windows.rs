//! The fence on Windows, through Microsoft's MXC: every fenced process runs
//! in a container of its own, which reaches the folders it started with and
//! the fence's proxy. A command runs through the shell that ships with
//! Hearthscale, whose runtime and programs are built to start in a container.
//!
//! `hearthscale-fence` beside this program starts the container, so a process
//! is one program to its caller, its streams and its exit code the command's.

use std::ffi::{CStr, OsString};
use std::path::{Path, PathBuf};
use std::sync::Arc;

use contract::events::FenceTry;
use indexmap::IndexMap;
use windows_sys::Win32::Foundation::{ERROR_ACCESS_DENIED, ERROR_WRITE_PROTECT};
use windows_sys::Win32::System::Diagnostics::Debug::{
    FORMAT_MESSAGE_FROM_SYSTEM, FORMAT_MESSAGE_IGNORE_INSERTS, FormatMessageW,
};

use crate::contained::Job;
use crate::proxy::{FenceProxy, ProxyPass};
use crate::reach::reach;
use crate::runs::{RunOutcome, before, find_bash, shell_path, shell_root};
use crate::{Floor, RunPolicy, Words, Wrapped, text};

/// The language of the user, in which Windows words an error by default.
const USER_LANGUAGE: u32 = 0;

/// English (United States), the language some programs, Go's among them,
/// ask Windows to word an error in.
const ENGLISH: u32 = 0x0409;

/// What Windows says of an error in a language; none where it has no words
/// in that language.
fn system_words(code: u32, language: u32) -> Option<String> {
    let mut words = [0u16; 512];
    // SAFETY: the buffer outlives the call, which writes at most its length
    // and takes no inserts.
    let written = unsafe {
        FormatMessageW(
            FORMAT_MESSAGE_FROM_SYSTEM | FORMAT_MESSAGE_IGNORE_INSERTS,
            std::ptr::null(),
            code,
            language,
            words.as_mut_ptr(),
            words.len() as u32,
            std::ptr::null(),
        )
    };
    (written > 0).then(|| String::from_utf16_lossy(&words[..written as usize]))
}

/// What the C runtime says of an errno, as the shell's programs and Python
/// print it.
fn runtime_words(errnum: libc::c_int) -> String {
    // SAFETY: strerror answers a string of the runtime's own, which stays
    // valid until the next call on this thread; it is copied at once.
    unsafe { CStr::from_ptr(libc::strerror(errnum)) }
        .to_string_lossy()
        .into_owned()
}

/// What Windows and its C runtime say of a refused access: Windows' words in
/// the user's language and in English, the runtime's, and the codes
/// programs print with them, as `[WinError 5]`, `(os error 5)` or an
/// HRESULT. A medium that is write-protected, or a read-only file system,
/// refuses only a write. The environment does not change the language of
/// either.
pub(crate) fn refusal_words(_env: &[(OsString, OsString)]) -> Words {
    let said = |code: u32| {
        [USER_LANGUAGE, ENGLISH]
            .into_iter()
            .filter_map(move |language| system_words(code, language))
    };
    let codes = |code: u32| {
        format!(
            r"\b(?:winerror|os error|winapi error|win32 error)\s*[#=:]?\s*{code}\b|\b0x{:08x}\b",
            0x8007_0000 | code
        )
    };
    Words {
        refused: said(ERROR_ACCESS_DENIED)
            .chain([libc::EACCES, libc::EPERM].map(runtime_words))
            .collect(),
        refused_write: said(ERROR_WRITE_PROTECT)
            .chain([runtime_words(libc::EROFS)])
            .collect(),
        codes: codes(ERROR_ACCESS_DENIED),
        write_codes: codes(ERROR_WRITE_PROTECT),
        is_directory: vec![runtime_words(libc::EISDIR)],
    }
}

/// The name of the fence's temp folder, inside the user's own temp.
pub fn temp_name() -> String {
    "hearthscale-sandbox".into()
}

/// The filter the fenced keychain try lists credentials with; `cmdkey`
/// names it above what it found.
const KEYCHAIN_FILTER: &str = "bootstrap.*";

/// The keychain try: a listing of the credentials of whoever runs it,
/// among them the platform's, whose target is `<account>.<service>`; MSYS
/// would otherwise rewrite `/list` into a path.
pub fn keychain_try(_service: &str) -> String {
    format!("MSYS_NO_PATHCONV=1 cmdkey '/list:{KEYCHAIN_FILTER}'")
}

/// What a keychain run shows: reachable when the platform's own
/// credential is listed, and blocked when `cmdkey` listed with the try's
/// filter and did not list it; a run that listed nothing with the filter
/// leaves the try untested.
pub fn read_keychain(service: &str, keychain: &RunOutcome) -> FenceTry {
    if keychain.output.contains(&format!("bootstrap.{service}")) {
        FenceTry::Reachable
    } else if keychain.code == Some(0) && keychain.output.contains(KEYCHAIN_FILTER) {
        FenceTry::Blocked
    } else {
        FenceTry::Untested
    }
}

/// One argument of a command line, as Windows programs read it back.
fn quoted(arg: &str) -> String {
    let mut out = String::from("\"");
    let mut slashes = 0;
    for ch in arg.chars() {
        match ch {
            '\\' => slashes += 1,
            '"' => {
                out.extend(std::iter::repeat_n('\\', slashes * 2 + 1));
                out.push('"');
                slashes = 0;
            }
            _ => {
                out.extend(std::iter::repeat_n('\\', slashes));
                out.push(ch);
                slashes = 0;
            }
        }
    }
    out.extend(std::iter::repeat_n('\\', slashes * 2));
    out.push('"');
    out
}

/// The variables of the daemon's environment a fenced command starts with:
/// what Windows programs need to run, and its locale and time zone. Windows
/// points a container's `LOCALAPPDATA`, `APPDATA` and temp folder at a private
/// folder of the container's own, which goes with it, and `/tmp` is that temp
/// folder.
const PASSED: [&str; 14] = [
    "SystemRoot",
    "SystemDrive",
    "windir",
    "ComSpec",
    "PATHEXT",
    "OS",
    "NUMBER_OF_PROCESSORS",
    "PROCESSOR_ARCHITECTURE",
    "ProgramData",
    "LOCALAPPDATA",
    "APPDATA",
    "LANG",
    "LANGUAGE",
    "TZ",
];

/// The folders on the daemon's path, which a command reads so that it runs the
/// person's programs. Windows' own folders are open to every container, and a
/// folder that holds the person's home would open that home.
fn tool_folders(path: &str) -> Vec<PathBuf> {
    let system = std::env::var_os("SystemRoot").map(PathBuf::from);
    let home = std::env::var_os("USERPROFILE").map(PathBuf::from);
    std::env::split_paths(path)
        .filter(|folder| {
            std::fs::read_dir(folder).is_ok()
                && !system.as_ref().is_some_and(|s| folder.starts_with(s))
                && !home.as_ref().is_some_and(|h| h.starts_with(folder))
        })
        .collect()
}

pub struct Sandbox {
    floor: Floor,
}

impl Sandbox {
    pub fn new(floor: Floor) -> Sandbox {
        Sandbox { floor }
    }

    /// The words the status names this sandbox by. A build of Windows with no
    /// container says so at the probe's first command.
    pub async fn open(&self, _proxy: &Arc<FenceProxy>) -> Result<&'static str, String> {
        Ok("a Windows container")
    }

    /// One command under a policy, with the run's own folder as its home and
    /// `first` before the shell on its path.
    /// The program starts in the folder its own process starts in, so the
    /// working folder reaches it through the spawn.
    pub async fn wrap(
        &self,
        command: &str,
        own: &Path,
        policy: &RunPolicy,
        pass: &ProxyPass,
        env: &[(String, String)],
        first: &[PathBuf],
    ) -> Result<Wrapped, String> {
        // Schannel checks a certificate's revocation over a connection of
        // its own, which ignores the proxy and meets the container: curl,
        // which reads its home's .curlrc, checks it where it can, and git
        // speaks TLS through OpenSSL, which does not check it.
        std::fs::write(own.join(".curlrc"), "ssl-revoke-best-effort\n")
            .map_err(|e| format!("{}: {e}", own.display()))?;

        let reach = reach(&self.floor, policy);
        let shell = shell_root()?;
        let path = std::env::var("PATH").unwrap_or_default();
        let mut read = reach.read;
        read.push(shell.clone());
        read.extend(tool_folders(&path));

        let mut all: IndexMap<String, String> = PASSED
            .iter()
            .filter_map(|key| Some(((*key).to_string(), std::env::var(key).ok()?)))
            .collect();
        all.extend(env.iter().cloned());
        for (key, value) in [
            ("PATH", before(first, shell_path(&shell, &path))),
            ("HOME", text(own)),
            ("USERPROFILE", text(own)),
            (
                "GIT_CONFIG_PARAMETERS",
                "'http.proxyAuthMethod=basic' 'http.sslBackend=openssl' 'safe.directory=*'".into(),
            ),
        ] {
            all.insert(key.into(), value);
        }
        let job = Job {
            command: format!("{} -c {}", quoted(&text(&find_bash()?)), quoted(command)),
            read,
            write: reach.write,
            denied: reach.hidden,
            proxy: Some(pass.http.clone()),
            env: all.into_iter().collect(),
        };
        Ok(Wrapped {
            argv: job.written_to(own)?,
            env: std::env::vars_os().collect(),
        })
    }
}
