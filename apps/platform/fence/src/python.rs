//! The Python an app's commands find: the interpreter that ships beside this
//! program, with its packages, and over it one lasting environment for each
//! app, which keeps what the app installs, with its caches beside it. Each
//! app's environment and caches lie in a folder of the platform's own, which
//! the app's commands write and its backend does not.

use std::path::{Path, PathBuf};

use tokio::process::Command;
use tokio::sync::{Mutex, OnceCell};

use crate::runs::shell_quote;

/// What a command's Python adds: the folders that go first on its path, the
/// folders it reads and writes, and its variables.
#[derive(Default)]
pub(crate) struct Python {
    pub path: Vec<PathBuf>,
    pub read: Vec<PathBuf>,
    pub write: Vec<PathBuf>,
    pub env: Vec<(String, String)>,
}

impl Python {
    /// What a command finds when its Python could not be made: each name of
    /// it answers why, and fails, while every other program runs. Bash reads
    /// a function from a variable named `BASH_FUNC_<name>%%`, and passes it
    /// on to every bash it starts.
    pub fn unavailable(why: &str) -> Python {
        let said = shell_quote(&format!("Python is not available: {why}"));
        Python {
            env: NAMES
                .iter()
                .map(|name| {
                    (
                        format!("BASH_FUNC_{name}%%"),
                        format!("() {{ printf '%s\\n' {said} >&2; return 127; }}"),
                    )
                })
                .collect(),
            ..Python::default()
        }
    }
}

/// The names a command finds its Python by.
const NAMES: [&str; 5] = ["python", "python3", "pip", "pip3", "uv"];

/// Text in UTF-8, charts drawn into files, none of the person's own
/// packages, and no interpreter that uv fetches.
const SETTINGS: [(&str, &str); 4] = [
    ("PYTHONUTF8", "1"),
    ("MPLBACKEND", "Agg"),
    ("PYTHONNOUSERSITE", "1"),
    ("UV_PYTHON_DOWNLOADS", "never"),
];

#[cfg(windows)]
const BIN: &str = "";
#[cfg(not(windows))]
const BIN: &str = "bin";

#[cfg(windows)]
const INTERPRETER: &str = "python.exe";
#[cfg(not(windows))]
const INTERPRETER: &str = "python3";

#[cfg(windows)]
const UV: &str = "uv.exe";
#[cfg(not(windows))]
const UV: &str = "uv";

/// The folder of an environment's programs.
#[cfg(windows)]
const PROGRAMS: &str = "Scripts";
#[cfg(not(windows))]
const PROGRAMS: &str = "bin";

/// One environment is made at a time.
static MAKING: Mutex<()> = Mutex::const_new(());

/// The `major.minor` of the Python that ships.
static VERSION: OnceCell<String> = OnceCell::const_new();

/// The Python that ships beside this program, or why it is missing.
fn shipped() -> Result<PathBuf, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let root = crate::dirname(&exe).join("python");
    if root.join(BIN).join(INTERPRETER).is_file() {
        Ok(root)
    } else {
        Err(format!(
            "the Python that ships with Hearthscale is missing: {}",
            root.display()
        ))
    }
}

/// A program run outside the fence to its end, with none of the person's own
/// Python settings; its error output when it fails.
async fn output(program: &Path, args: &[&std::ffi::OsStr]) -> Result<String, String> {
    let mut command = Command::new(program);
    command
        .args(args)
        .env_remove("PYTHONHOME")
        .env_remove("PYTHONPATH")
        .env_remove("VIRTUAL_ENV")
        .stdin(std::process::Stdio::null());
    #[cfg(windows)]
    command.creation_flags(0x0800_0000);
    let out = command
        .output()
        .await
        .map_err(|e| format!("{}: {e}", program.display()))?;
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).trim().to_string())
    }
}

async fn version(bin: &Path) -> Result<&'static String, String> {
    let interpreter = bin.join(INTERPRETER);
    VERSION
        .get_or_try_init(|| async move {
            output(
                &interpreter,
                &[
                    "-I".as_ref(),
                    "-c".as_ref(),
                    "import sys; print('%d.%d' % sys.version_info[:2])".as_ref(),
                ],
            )
            .await
        })
        .await
}

/// What an environment was made over, by its `pyvenv.cfg`.
enum Made {
    /// Nothing, or another version of Python.
    Other,
    /// This version of Python, in another interpreter folder.
    Moved,
    /// This version, in this interpreter folder.
    Current,
}

fn made_over(environment: &Path, bin: &Path, version: &str) -> Made {
    let Ok(config) = std::fs::read_to_string(environment.join("pyvenv.cfg")) else {
        return Made::Other;
    };
    let value = |key: &str| {
        config.lines().find_map(|line| {
            let (k, v) = line.split_once('=')?;
            (k.trim() == key).then(|| v.trim().to_string())
        })
    };
    let same_version = value("version_info")
        .is_some_and(|v| v == version || v.starts_with(&format!("{version}.")));
    let same_home = value("home").is_some_and(|home| {
        std::fs::canonicalize(home)
            .ok()
            .is_some_and(|home| std::fs::canonicalize(bin).is_ok_and(|bin| home == bin))
    });
    match (same_version, same_home) {
        (false, _) => Made::Other,
        (true, false) => Made::Moved,
        (true, true) => Made::Current,
    }
}

/// Makes an app's environment, with pip from the wheel the Python that
/// ships carries: anew where it is missing or was made over another
/// version, and over its own packages where the same version moved, as the
/// Python of an AppImage does at each start.
async fn make(root: &Path, environment: &Path, cache: &Path) -> Result<(), String> {
    let bin = root.join(BIN);
    let version = version(&bin).await?;
    if matches!(made_over(environment, &bin, version), Made::Current) {
        return Ok(());
    }
    let _making = MAKING.lock().await;
    let keep = match made_over(environment, &bin, version) {
        Made::Current => return Ok(()),
        Made::Moved => true,
        Made::Other => false,
    };
    if !keep && environment.exists() {
        std::fs::remove_dir_all(environment)
            .map_err(|e| format!("{}: {e}", environment.display()))?;
    }
    let stdlib = if cfg!(windows) {
        root.join("Lib")
    } else {
        root.join("lib").join(format!("python{version}"))
    };
    let wheels = stdlib.join("ensurepip").join("_bundled");
    let uv_cache = cache.join("uv");
    let mut args: Vec<&std::ffi::OsStr> = vec![
        "venv".as_ref(),
        "--quiet".as_ref(),
        "--no-config".as_ref(),
        "--system-site-packages".as_ref(),
        "--seed".as_ref(),
        "--offline".as_ref(),
        "--no-index".as_ref(),
        "--find-links".as_ref(),
        wheels.as_os_str(),
        "--cache-dir".as_ref(),
        uv_cache.as_os_str(),
    ];
    if keep {
        args.push("--allow-existing".as_ref());
    }
    let interpreter = bin.join(INTERPRETER);
    args.extend([
        "--python".as_ref(),
        interpreter.as_os_str(),
        environment.as_os_str(),
    ]);
    output(&bin.join(UV), &args).await.map_err(|why| {
        format!(
            "the Python environment {} was not made: {why}",
            environment.display()
        )
    })?;
    // An environment on Windows has no `python3` of its own.
    #[cfg(windows)]
    {
        let programs = environment.join(PROGRAMS);
        std::fs::copy(programs.join("python.exe"), programs.join("python3.exe"))
            .map_err(|e| format!("{}: {e}", programs.display()))?;
    }
    Ok(())
}

/// The Python of a command whose app keeps its environment and caches in
/// `folder`: the app's environment, made where it is not current, then the
/// Python that ships. No Python ships for macOS.
pub(crate) async fn ready(folder: &Path) -> Result<Python, String> {
    if cfg!(target_os = "macos") {
        return Ok(Python::default());
    }
    let root = shipped()?;
    std::fs::create_dir_all(folder).map_err(|e| format!("{}: {e}", folder.display()))?;
    let environment = folder.join("env");
    let cache = folder.join("cache");
    make(&root, &environment, &cache).await?;
    let text = |path: &Path| crate::text(path);
    let mut env: Vec<(String, String)> = SETTINGS
        .iter()
        .map(|(k, v)| ((*k).to_string(), (*v).to_string()))
        .collect();
    env.extend([
        ("VIRTUAL_ENV".to_string(), text(&environment)),
        ("PIP_CACHE_DIR".to_string(), text(&cache.join("pip"))),
        ("UV_CACHE_DIR".to_string(), text(&cache.join("uv"))),
        ("MPLCONFIGDIR".to_string(), text(&cache.join("matplotlib"))),
    ]);
    // A Windows container makes no hard link.
    #[cfg(windows)]
    env.push(("UV_LINK_MODE".to_string(), "copy".to_string()));
    Ok(Python {
        path: vec![environment.join(PROGRAMS), root.join(BIN)],
        read: vec![root],
        write: vec![folder.to_path_buf()],
        env,
    })
}
