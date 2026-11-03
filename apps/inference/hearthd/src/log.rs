//! One rotating log under the data root: `logs/hearthd.log`, rolled over
//! into `.1`, `.2` and `.3` at the size cap. A process with a console
//! also writes the same lines to stdout.

use std::fs::{File, OpenOptions};
use std::io::{IsTerminal, Write};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use tracing_subscriber::layer::SubscriberExt;
use tracing_subscriber::util::SubscriberInitExt;
use tracing_subscriber::Layer;

const CAP_BYTES: u64 = 8 * 1024 * 1024;
const KEPT: usize = 3;

pub fn dir() -> PathBuf {
    crate::paths::data_dir().join("logs")
}

pub fn file() -> PathBuf {
    dir().join("hearthd.log")
}

struct Rotating {
    file: File,
    written: u64,
}

#[derive(Clone)]
struct Writer(Arc<Mutex<Rotating>>);

fn open() -> std::io::Result<Rotating> {
    std::fs::create_dir_all(dir())?;
    let file = OpenOptions::new().create(true).append(true).open(file())?;
    let written = file.metadata()?.len();
    Ok(Rotating { file, written })
}

fn rotate(state: &mut Rotating) -> std::io::Result<()> {
    let base = file();
    let numbered = |n: usize| base.with_extension(format!("log.{n}"));
    let _ = std::fs::remove_file(numbered(KEPT));
    for n in (1..KEPT).rev() {
        let _ = std::fs::rename(numbered(n), numbered(n + 1));
    }
    std::fs::rename(&base, numbered(1))?;
    *state = open()?;
    Ok(())
}

impl Write for Writer {
    fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
        let mut state = self.0.lock().unwrap();
        if state.written + buf.len() as u64 > CAP_BYTES {
            rotate(&mut state)?;
        }
        let n = state.file.write(buf)?;
        state.written += n as u64;
        Ok(n)
    }

    fn flush(&mut self) -> std::io::Result<()> {
        self.0.lock().unwrap().file.flush()
    }
}

/// A Unix-seconds time as a person reads it on the console: hours,
/// minutes and seconds, in UTC.
pub fn clock(unix_seconds: u64) -> String {
    let day = unix_seconds % 86_400;
    format!("{:02}:{:02}:{:02}", day / 3600, day % 3600 / 60, day % 60)
}

struct Clock;

impl tracing_subscriber::fmt::time::FormatTime for Clock {
    fn format_time(&self, w: &mut tracing_subscriber::fmt::format::Writer<'_>) -> std::fmt::Result {
        w.write_str(&clock(crate::clock::unix_now()))
    }
}

/// Colour is for a person at a terminal; a redirected stream and
/// `NO_COLOR` both take plain text.
pub fn colour() -> bool {
    std::io::stdout().is_terminal() && std::env::var_os("NO_COLOR").is_none()
}

/// Installs the subscriber: the file always, stdout when asked. The
/// dashboard verbosity setting applies to the file, live viewer and console.
pub fn init(stdout: bool) -> std::io::Result<()> {
    static STARTED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
    if STARTED.swap(true, std::sync::atomic::Ordering::AcqRel) {
        return Ok(());
    }
    let writer = Writer(Arc::new(Mutex::new(open()?)));
    let settings = crate::settings::load().map_err(std::io::Error::other)?;
    crate::diagnostics::configure(settings.verbose_logs, settings.redact_logs);
    let filter = || tracing_subscriber::filter::filter_fn(crate::diagnostics::enabled);
    let file_layer = tracing_subscriber::fmt::layer()
        .with_ansi(false)
        .with_writer(move || writer.clone())
        .with_filter(filter());
    let registry = tracing_subscriber::registry()
        .with(file_layer)
        .with(crate::diagnostics::Capture.with_filter(filter()));
    if stdout {
        registry
            .with(
                tracing_subscriber::fmt::layer()
                    .with_ansi(colour())
                    .with_timer(Clock)
                    .with_target(false)
                    .with_filter(filter()),
            )
            .init();
    } else {
        registry.init();
    }
    Ok(())
}
