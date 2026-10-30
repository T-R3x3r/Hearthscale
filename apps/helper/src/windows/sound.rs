//! The sound of one program: the system's process loopback, which hears
//! what a process and the processes it started play, converted by the
//! audio engine to 16 kHz mono 16-bit PCM. The loopback takes a process
//! with its whole tree or every process but the tree, never one process
//! alone, so a program is captured only while no program of Hearthscale's
//! runs in its tree: the start refuses it, and a capture ends once one
//! does, read each `TREE_CHECK`. Only a process that holds an audio
//! session, as `programs` lists it, is captured. Each capture runs on a thread
//! of its own and sends its sound in parts of `PART` samples. The loopback
//! client hands a packet each 10 ms, also while the program plays nothing,
//! and drops some tens of milliseconds when the program starts or stops a
//! stream. The packets' positions on the performance counter place them on
//! a timeline that keeps to the clock: a gap is filled with silence, and
//! while no packet comes, silence fills the timeline up to `LAG` behind
//! the clock. The start answers the moment the timeline begins, in
//! milliseconds since the Unix epoch, so each part's time is its samples
//! before it.

use std::collections::{BTreeMap, BTreeSet};
use std::mem::ManuallyDrop;
use std::ptr::null_mut;
use std::slice;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Sender};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use windows::Wdk::System::SystemServices::RtlGetVersion;
use windows::Win32::Foundation::{HANDLE, S_OK, WAIT_EVENT, WAIT_OBJECT_0, WAIT_TIMEOUT};
use windows::Win32::Media::Audio::{
    AUDCLNT_BUFFERFLAGS_SILENT, AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM,
    AUDCLNT_STREAMFLAGS_EVENTCALLBACK, AUDCLNT_STREAMFLAGS_LOOPBACK,
    AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY, AUDIOCLIENT_ACTIVATION_PARAMS,
    AUDIOCLIENT_ACTIVATION_PARAMS_0, AUDIOCLIENT_ACTIVATION_TYPE_PROCESS_LOOPBACK,
    AUDIOCLIENT_PROCESS_LOOPBACK_PARAMS, ActivateAudioInterfaceAsync, DEVICE_STATE_ACTIVE,
    IActivateAudioInterfaceAsyncOperation, IActivateAudioInterfaceCompletionHandler,
    IActivateAudioInterfaceCompletionHandler_Impl, IAudioCaptureClient, IAudioClient,
    IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator, MMDeviceEnumerator,
    PROCESS_LOOPBACK_MODE_INCLUDE_TARGET_PROCESS_TREE, VIRTUAL_AUDIO_DEVICE_PROCESS_LOOPBACK,
    WAVE_FORMAT_PCM, WAVEFORMATEX, eRender,
};
use windows::Win32::System::Com::StructuredStorage::PROPVARIANT;
use windows::Win32::System::Com::{
    BLOB, CLSCTX_ALL, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, CoUninitialize,
};
use windows::Win32::System::Performance::{QueryPerformanceCounter, QueryPerformanceFrequency};
use windows::Win32::System::SystemInformation::OSVERSIONINFOW;
use windows::Win32::System::Threading::{
    CreateEventW, OpenProcess, PROCESS_SYNCHRONIZE, WaitForMultipleObjects, WaitForSingleObject,
};
use windows::Win32::System::Variant::VT_BLOB;
use windows::core::{Interface, Owned, Ref, implement};

use super::programs::tree_holds_own;
use super::{file_name, is_own, program_path};
use crate::protocol::{SoundProgram, sound, sound_ended};

/// The samples of a second.
const RATE: u32 = 16_000;

/// The samples of a part: half a second.
const PART: usize = 8_000;

/// The units of a second of the packets' positions, which are 100 ns.
const UNITS: i128 = 10_000_000;

/// How far behind the clock silence fills the timeline while no packet
/// comes, so that a late packet still finds its place: 200 ms.
const LAG: i64 = RATE as i64 / 5;

/// How far a packet may sit from the end of the timeline and still follow
/// it directly: 1 ms.
const SLACK: i64 = RATE as i64 / 1000;

/// The longest wait for a packet, in milliseconds.
const WAIT_MS: u32 = 100;

/// The build of Windows 10 version 2004, which brought process loopback.
const PROCESS_LOOPBACK_BUILD: u32 = 19041;

/// How often a capture reads its program's tree again for Hearthscale's
/// own programs.
const TREE_CHECK: Duration = Duration::from_secs(1);

/// Why a program whose tree holds one of Hearthscale's programs is not
/// captured.
const OWN_IN_TREE: &str =
    "A program of Hearthscale runs under this program, and its sound is not captured.";

/// The captures that run, by their ids.
static CAPTURES: Mutex<BTreeMap<String, Capture>> = Mutex::new(BTreeMap::new());

struct Capture {
    /// Set by a stop; the capture's thread reads it at each packet.
    stopped: Arc<AtomicBool>,
    thread: JoinHandle<()>,
}

/// The processes that hold an audio session on an active render device,
/// other than the system sounds and Hearthscale's own programs, one entry
/// each, by program and process.
pub fn programs() -> Result<Vec<SoundProgram>, String> {
    let processes = in_mta(sessions)
        .flatten()
        .map_err(|e| format!("The audio devices could not be read: {}", e.message()))?;
    let mut programs: Vec<SoundProgram> = processes
        .into_iter()
        .filter_map(|process| {
            let path = program_path(process).filter(|path| !is_own(path))?;
            Some(SoundProgram {
                process,
                program: file_name(&path).to_owned(),
            })
        })
        .collect();
    programs.sort_by_cached_key(|p| (p.program.to_lowercase(), p.process));
    Ok(programs)
}

/// The processes of the audio sessions on every active render device,
/// other than the system sounds. A device or a session that cannot be
/// read, as one removed meanwhile, holds none.
fn sessions() -> windows::core::Result<BTreeSet<u32>> {
    let mut processes = BTreeSet::new();
    unsafe {
        let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let endpoints = devices.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE)?;
        for index in 0..endpoints.GetCount()? {
            let Ok(sessions) = endpoints
                .Item(index)
                .and_then(|device| device.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None))
                .and_then(|manager| manager.GetSessionEnumerator())
            else {
                continue;
            };
            for index in 0..sessions.GetCount().unwrap_or(0) {
                let Ok(session) = sessions
                    .GetSession(index)
                    .and_then(|session| session.cast::<IAudioSessionControl2>())
                else {
                    continue;
                };
                if session.IsSystemSoundsSession() != S_OK
                    && let Ok(process) = session.GetProcessId()
                    && process != 0
                {
                    processes.insert(process);
                }
            }
        }
    }
    Ok(processes)
}

/// Starts to capture the sound of a process and of the processes it
/// started, as `capture`; answers once the capture runs, with the moment
/// its timeline begins in milliseconds since the Unix epoch.
pub fn start(capture: String, process: u32) -> Result<f64, String> {
    if !has_process_loopback() {
        return Err("The sound of one program needs Windows 10 version 2004 or later.".into());
    }
    // Held until the capture is listed, so that a capture that ends at
    // once finds itself among the running.
    let mut captures = CAPTURES.lock().expect("the captures are never poisoned");
    if captures.contains_key(&capture) {
        return Err(format!("The capture {capture} already runs."));
    }
    let path =
        program_path(process).ok_or_else(|| format!("No program runs as process {process}."))?;
    if is_own(&path) {
        return Err(format!(
            "Process {process} is one of Hearthscale's own programs."
        ));
    }
    let playing = in_mta(sessions)
        .flatten()
        .map_err(|e| format!("The audio devices could not be read: {}", e.message()))?;
    if !playing.contains(&process) {
        return Err(format!(
            "Process {process} plays no sound; the devices of the source list the programs that do."
        ));
    }
    match tree_holds_own(process) {
        Some(false) => {}
        Some(true) => return Err(OWN_IN_TREE.into()),
        None => return Err("The processes could not be read.".into()),
    }
    let stopped = Arc::new(AtomicBool::new(false));
    let (started, result) = mpsc::channel();
    let thread = thread::spawn({
        let (capture, stopped) = (capture.clone(), stopped.clone());
        move || run(&capture, process, &stopped, &started)
    });
    let started_at = result.recv().expect("the capture answers its start")?;
    captures.insert(capture, Capture { stopped, thread });
    Ok(started_at)
}

/// Stops a capture, and waits for its thread, so that no part of it
/// follows.
pub fn stop(capture: &str) {
    let removed = CAPTURES
        .lock()
        .expect("the captures are never poisoned")
        .remove(capture);
    if let Some(Capture { stopped, thread }) = removed {
        stopped.store(true, Ordering::Relaxed);
        let _ = thread.join();
    }
}

/// The thread of one capture.
fn run(capture: &str, process: u32, stopped: &AtomicBool, started: &Sender<Result<f64, String>>) {
    let ran = in_mta(|| match Stream::open(process) {
        Ok(stream) => {
            let _ = started.send(Ok(stream.started_at));
            stream.run(capture, stopped)
        }
        Err(why) => {
            let _ = started.send(Err(why));
            None
        }
    });
    match ran {
        Ok(Some(reason)) => {
            let mut captures = CAPTURES.lock().expect("the captures are never poisoned");
            if captures.remove(capture).is_some() {
                sound_ended(capture, &reason);
            }
        }
        Ok(None) => {}
        Err(e) => {
            let _ = started.send(Err(cannot_capture(&e)));
        }
    }
}

fn cannot_capture(e: &windows::core::Error) -> String {
    format!("The program's sound cannot be captured: {}", e.message())
}

/// Runs `work` with the thread in the multithreaded apartment.
fn in_mta<T>(work: impl FnOnce() -> T) -> windows::core::Result<T> {
    unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.ok()?;
    let done = work();
    unsafe { CoUninitialize() };
    Ok(done)
}

/// Whether this Windows has process loopback. `RtlGetVersion` names the
/// real build, which `GetVersionExW` hides from a program with no
/// manifest.
fn has_process_loopback() -> bool {
    let mut version = OSVERSIONINFOW {
        dwOSVersionInfoSize: size_of::<OSVERSIONINFOW>() as u32,
        ..Default::default()
    };
    unsafe { RtlGetVersion(&mut version) }.is_ok()
        && version.dwBuildNumber >= PROCESS_LOOPBACK_BUILD
}

/// A process loopback stream that runs.
struct Stream {
    packets: IAudioCaptureClient,
    /// Held: the stream runs while its client lives.
    _client: IAudioClient,
    /// Signalled by the system when a packet is ready.
    ready: Owned<HANDLE>,
    /// Signalled when the program's process ends.
    ended: Owned<HANDLE>,
    /// The performance counter at the start.
    start: i128,
    /// The start in milliseconds since the Unix epoch.
    started_at: f64,
    /// The program's process, whose tree is read again each `TREE_CHECK`.
    process: u32,
}

impl Stream {
    /// The stream of a process that runs; answers why not in words.
    fn open(process: u32) -> Result<Self, String> {
        let ended = unsafe { OpenProcess(PROCESS_SYNCHRONIZE, false, process) }
            .map(|handle| unsafe { Owned::new(handle) })
            .map_err(|e| cannot_capture(&e))?;
        // A process that ended keeps its id while another program holds a
        // handle to it.
        if unsafe { WaitForSingleObject(*ended, 0) } == WAIT_OBJECT_0 {
            return Err(format!("No program runs as process {process}."));
        }
        Self::begin(process, ended).map_err(|e| cannot_capture(&e))
    }

    fn begin(process: u32, ended: Owned<HANDLE>) -> windows::core::Result<Self> {
        unsafe {
            let client = activate(process)?;
            let format = WAVEFORMATEX {
                wFormatTag: WAVE_FORMAT_PCM as u16,
                nChannels: 1,
                nSamplesPerSec: RATE,
                nAvgBytesPerSec: RATE * 2,
                nBlockAlign: 2,
                wBitsPerSample: 16,
                cbSize: 0,
            };
            // The loopback client has no mix format and keeps a buffer of
            // one 10 ms period whatever the request asks, so the thread
            // takes each packet at its event.
            client.Initialize(
                AUDCLNT_SHAREMODE_SHARED,
                AUDCLNT_STREAMFLAGS_LOOPBACK
                    | AUDCLNT_STREAMFLAGS_EVENTCALLBACK
                    | AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM
                    | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY,
                0,
                0,
                &format,
                None,
            )?;
            let ready = Owned::new(CreateEventW(None, false, false, None)?);
            client.SetEventHandle(*ready)?;
            let packets = client.GetService()?;
            client.Start()?;
            Ok(Self {
                packets,
                _client: client,
                ready,
                ended,
                start: now(),
                started_at: std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map_or(0.0, |since| since.as_secs_f64() * 1000.0),
                process,
            })
        }
    }

    /// Sends the sound until a stop or the end; answers why the capture
    /// ended, or none after a stop.
    fn run(self, capture: &str, stopped: &AtomicBool) -> Option<String> {
        const PROCESS_ENDED: WAIT_EVENT = WAIT_EVENT(WAIT_OBJECT_0.0 + 1);
        let mut timeline = Timeline {
            capture,
            start: self.start,
            placed: 0,
            part: Vec::with_capacity(PART * 2),
        };
        let mut checked = Instant::now();
        loop {
            let woke =
                unsafe { WaitForMultipleObjects(&[*self.ready, *self.ended], false, WAIT_MS) };
            if stopped.load(Ordering::Relaxed) {
                return None;
            }
            if checked.elapsed() >= TREE_CHECK {
                checked = Instant::now();
                if tree_holds_own(self.process) != Some(false) {
                    return Some(OWN_IN_TREE.into());
                }
            }
            match woke {
                WAIT_OBJECT_0 | WAIT_TIMEOUT => {}
                PROCESS_ENDED => return Some("The program ended.".into()),
                _ => return Some(failed(&windows::core::Error::from_thread())),
            }
            if let Err(e) = self.drain(&mut timeline) {
                return Some(failed(&e));
            }
            timeline.keep_up();
        }
    }

    /// Places every packet that waits on the timeline.
    fn drain(&self, timeline: &mut Timeline) -> windows::core::Result<()> {
        unsafe {
            while self.packets.GetNextPacketSize()? > 0 {
                let (mut data, mut frames, mut flags, mut at) = (null_mut(), 0, 0, 0);
                self.packets
                    .GetBuffer(&mut data, &mut frames, &mut flags, None, Some(&mut at))?;
                let silent = flags & AUDCLNT_BUFFERFLAGS_SILENT.0 as u32 != 0;
                let pcm = (!silent).then(|| slice::from_raw_parts(data, frames as usize * 2));
                timeline.place(i128::from(at), pcm, frames as usize);
                self.packets.ReleaseBuffer(frames)?;
            }
        }
        Ok(())
    }
}

fn failed(e: &windows::core::Error) -> String {
    format!("The capture failed: {}", e.message())
}

/// The audio client of a process's sound and of the processes it started.
fn activate(process: u32) -> windows::core::Result<IAudioClient> {
    let mut params = AUDIOCLIENT_ACTIVATION_PARAMS {
        ActivationType: AUDIOCLIENT_ACTIVATION_TYPE_PROCESS_LOOPBACK,
        Anonymous: AUDIOCLIENT_ACTIVATION_PARAMS_0 {
            ProcessLoopbackParams: AUDIOCLIENT_PROCESS_LOOPBACK_PARAMS {
                TargetProcessId: process,
                ProcessLoopbackMode: PROCESS_LOOPBACK_MODE_INCLUDE_TARGET_PROCESS_TREE,
            },
        },
    };
    // The blob points at `params`, which `PropVariantClear`, the value's
    // drop, would free.
    let mut value = ManuallyDrop::new(PROPVARIANT::default());
    let (done, completed) = mpsc::channel();
    let handler: IActivateAudioInterfaceCompletionHandler = Activated(done).into();
    unsafe {
        let blob = &mut *value.Anonymous.Anonymous;
        blob.vt = VT_BLOB;
        blob.Anonymous.blob = BLOB {
            cbSize: size_of_val(&params) as u32,
            pBlobData: (&raw mut params).cast(),
        };
        let operation = ActivateAudioInterfaceAsync(
            VIRTUAL_AUDIO_DEVICE_PROCESS_LOOPBACK,
            &IAudioClient::IID,
            Some(&*value),
            &handler,
        )?;
        completed.recv().expect("the activation calls its handler");
        let (mut result, mut client) = (S_OK, None);
        operation.GetActivateResult(&mut result, &mut client)?;
        result.ok()?;
        client
            .expect("an activation that succeeds gives its interface")
            .cast()
    }
}

/// The handler of an activation, which tells the thread that waits for it.
#[implement(IActivateAudioInterfaceCompletionHandler)]
struct Activated(Sender<()>);

impl IActivateAudioInterfaceCompletionHandler_Impl for Activated_Impl {
    fn ActivateCompleted(
        &self,
        _operation: Ref<IActivateAudioInterfaceAsyncOperation>,
    ) -> windows::core::Result<()> {
        let _ = self.0.send(());
        Ok(())
    }
}

/// The performance counter now, in the units of the packets' positions.
fn now() -> i128 {
    let (mut count, mut frequency) = (0, 0);
    unsafe {
        let _ = QueryPerformanceCounter(&mut count);
        let _ = QueryPerformanceFrequency(&mut frequency);
    }
    i128::from(count) * UNITS / i128::from(frequency)
}

/// A capture's sound as samples from its start, sent in parts of `PART`
/// samples.
struct Timeline<'a> {
    capture: &'a str,
    /// The performance counter at the start.
    start: i128,
    /// The samples on the timeline.
    placed: i64,
    part: Vec<u8>,
}

impl Timeline<'_> {
    /// The sample of the timeline at a position of the performance counter.
    fn sample_at(&self, at: i128) -> i64 {
        ((at - self.start) * i128::from(RATE) / UNITS) as i64
    }

    /// Places a packet that the system captured from `at`: its PCM, or
    /// `frames` samples of silence. Silence fills a gap before it, and the
    /// samples the timeline holds already are dropped from it.
    fn place(&mut self, at: i128, pcm: Option<&[u8]>, frames: usize) {
        let first = self.sample_at(at);
        let skip = if first - self.placed > SLACK {
            self.silence((first - self.placed) as usize);
            0
        } else if self.placed - first > SLACK {
            ((self.placed - first) as usize).min(frames)
        } else {
            0
        };
        match pcm {
            Some(pcm) => self.push(&pcm[skip * 2..]),
            None => self.silence(frames - skip),
        }
    }

    /// Fills the timeline with silence up to `LAG` behind the clock.
    fn keep_up(&mut self) {
        let due = self.sample_at(now()) - LAG;
        if due > self.placed {
            self.silence((due - self.placed) as usize);
        }
    }

    fn silence(&mut self, samples: usize) {
        self.push(&vec![0; samples * 2]);
    }

    /// Adds PCM to the timeline, and sends each part it completes.
    fn push(&mut self, mut pcm: &[u8]) {
        self.placed += (pcm.len() / 2) as i64;
        while !pcm.is_empty() {
            let (taken, rest) = pcm.split_at((PART * 2 - self.part.len()).min(pcm.len()));
            self.part.extend_from_slice(taken);
            pcm = rest;
            if self.part.len() == PART * 2 {
                sound(self.capture, &self.part);
                self.part.clear();
            }
        }
    }
}
