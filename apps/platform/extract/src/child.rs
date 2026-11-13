//! The child process a file is read in: the running program started again
//! with [`CHILD`] and the format's extension as its arguments, followed by
//! [`PICTURE`] and a page's number where it reads that page's picture, the
//! file's bytes on its standard input and its answer as JSON on its
//! standard output. The child limits its own memory to [`MEMORY_LIMIT`]
//! before it reads; the parent ends it after [`TIME_LIMIT`].

use std::ffi::OsString;
use std::io::{BufWriter, Read, Write};
use std::process::{ExitCode, Stdio};
use std::time::Duration;

use serde::de::DeserializeOwned;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::process::Command;

use crate::{Error, Format, Page, Picture};

/// The first argument that starts the program as the child.
pub const CHILD: &str = "extract-pages";

/// The argument after the format that asks for a page's picture.
const PICTURE: &str = "picture";

pub(crate) const MEMORY_LIMIT: u64 = 2 << 30;
pub(crate) const TIME_LIMIT: Duration = Duration::from_secs(60);

/// How much of the child's error output is kept to say why it stopped.
const ERROR_LIMIT: u64 = 64 << 10;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

fn stopped(why: impl std::fmt::Display) -> Error {
    Error::Unreadable(format!("the reader stopped: {why}"))
}

pub async fn pages(format: Format, bytes: &[u8]) -> Result<Vec<Page>, Error> {
    run(&[format.word()], bytes).await
}

pub async fn picture(format: Format, bytes: &[u8], page: usize) -> Result<Option<Picture>, Error> {
    run(&[format.word(), PICTURE, &page.to_string()], bytes).await
}

/// The child's answer to the arguments after [`CHILD`].
async fn run<T: DeserializeOwned>(args: &[&str], bytes: &[u8]) -> Result<T, Error> {
    let mut command = Command::new(std::env::current_exe().map_err(stopped)?);
    command
        .arg(CHILD)
        .args(args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    #[cfg(windows)]
    command.creation_flags(CREATE_NO_WINDOW);
    let mut child = command.spawn().map_err(stopped)?;
    let (Some(mut input), Some(output), Some(errors)) =
        (child.stdin.take(), child.stdout.take(), child.stderr.take())
    else {
        return Err(stopped("its streams are not piped"));
    };
    let run = async {
        let (mut output, mut errors) = (output.take(MEMORY_LIMIT), errors.take(ERROR_LIMIT));
        let mut answer = Vec::new();
        let mut said = Vec::new();
        let (_, read, _) = tokio::join!(
            async move {
                // A child that stops early closes its input; its exit says why.
                let _ = input.write_all(bytes).await;
            },
            output.read_to_end(&mut answer),
            errors.read_to_end(&mut said),
        );
        read.map_err(stopped)?;
        if answer.len() as u64 >= MEMORY_LIMIT {
            return Err(Error::OutOfMemory);
        }
        let status = child.wait().await.map_err(stopped)?;
        if status.success() {
            return serde_json::from_slice::<Result<T, Error>>(&answer).map_err(stopped)?;
        }
        // Rust's runtime names a failed allocation and a panic on the
        // child's error output before the child ends.
        let said = String::from_utf8_lossy(&said);
        if said.contains("memory allocation of") || said.contains("capacity overflow") {
            return Err(Error::OutOfMemory);
        }
        Err(stopped(
            said.lines()
                .rev()
                .find(|line| !line.trim().is_empty() && !line.starts_with("note: "))
                .map_or_else(|| status.to_string(), str::to_string),
        ))
    };
    tokio::time::timeout(TIME_LIMIT, run)
        .await
        .unwrap_or(Err(Error::OutOfTime))
}

/// The child's entry, given its arguments after [`CHILD`].
pub fn child(mut args: impl Iterator<Item = OsString>) -> ExitCode {
    let read = limit_memory().and_then(|()| {
        let format = args
            .next()
            .and_then(|word| Format::of(&format!(".{}", word.to_string_lossy())))
            .ok_or_else(|| stopped("it was given no format"))?;
        let page = match args.next() {
            Some(word) if word == PICTURE => Some(
                args.next()
                    .and_then(|number| number.to_string_lossy().parse::<usize>().ok())
                    .ok_or_else(|| stopped("it was given no page"))?,
            ),
            Some(_) => return Err(stopped("it was given an unknown request")),
            None => None,
        };
        let mut bytes = Vec::new();
        std::io::stdin()
            .lock()
            .read_to_end(&mut bytes)
            .map_err(stopped)?;
        Ok((format, page, bytes))
    });
    let mut out = BufWriter::new(std::io::stdout().lock());
    let written = match read {
        Ok((format, Some(page), bytes)) => {
            serde_json::to_writer(&mut out, &format.picture_here(&bytes, page))
        }
        Ok((format, None, bytes)) => serde_json::to_writer(&mut out, &format.read(&bytes)),
        Err(error) => serde_json::to_writer(&mut out, &Err::<(), Error>(error)),
    };
    match written.map(|()| out.flush()) {
        Ok(Ok(())) => ExitCode::SUCCESS,
        _ => ExitCode::FAILURE,
    }
}

/// Puts this process in a job of its own that holds its committed memory
/// under the limit.
#[cfg(windows)]
fn limit_memory() -> Result<(), Error> {
    use windows_sys::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JOB_OBJECT_LIMIT_PROCESS_MEMORY,
        JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JobObjectExtendedLimitInformation,
        SetInformationJobObject,
    };
    use windows_sys::Win32::System::Threading::GetCurrentProcess;
    let limited = unsafe {
        let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
        let mut limits: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
        limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_PROCESS_MEMORY;
        limits.ProcessMemoryLimit = MEMORY_LIMIT as usize;
        !job.is_null()
            && SetInformationJobObject(
                job,
                JobObjectExtendedLimitInformation,
                (&raw const limits).cast(),
                size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            ) != 0
            && AssignProcessToJobObject(job, GetCurrentProcess()) != 0
    };
    if limited {
        Ok(())
    } else {
        Err(stopped(format!(
            "its memory could not be limited: {}",
            std::io::Error::last_os_error()
        )))
    }
}

/// Holds this process's address space under the limit.
#[cfg(unix)]
fn limit_memory() -> Result<(), Error> {
    let limit = libc::rlimit {
        rlim_cur: MEMORY_LIMIT as libc::rlim_t,
        rlim_max: MEMORY_LIMIT as libc::rlim_t,
    };
    if unsafe { libc::setrlimit(libc::RLIMIT_AS, &limit) } == 0 {
        Ok(())
    } else {
        Err(stopped(format!(
            "its memory could not be limited: {}",
            std::io::Error::last_os_error()
        )))
    }
}
