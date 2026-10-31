//! The microphone and the camera in use by another program. The
//! microphone: the audio sessions of every capture device, read once each
//! `POLL` while a watch hears it, where a session that captures now is
//! active. The camera: Media Foundation's reports of sensor activity, which
//! name the processes that stream from each camera. Neither counts
//! Hearthscale's own programs. Each change of whether some other program
//! uses a device fires; the state when the helper starts to hear a device
//! fires nothing.

use std::sync::{Mutex, OnceLock, mpsc};
use std::thread;
use std::time::Duration;

use serde_json::json;
use windows::Win32::Foundation::S_OK;
use windows::Win32::Media::Audio::{
    AudioSessionStateActive, DEVICE_STATE_ACTIVE, IAudioSessionControl2, IAudioSessionManager2,
    IMMDeviceCollection, IMMDeviceEnumerator, MMDeviceEnumerator, eCapture,
};
use windows::Win32::Media::MediaFoundation::{
    IMFSensorActivitiesReport, IMFSensorActivitiesReportCallback,
    IMFSensorActivitiesReportCallback_Impl, MF_VERSION, MFCreateSensorActivityMonitor,
    MFSTARTUP_FULL, MFStartup,
};
use windows::Win32::System::Com::{
    CLSCTX_ALL, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx,
};
use windows::Win32::System::LibraryLoader::{
    GetProcAddress, LOAD_LIBRARY_SEARCH_SYSTEM32, LoadLibraryExW,
};
use windows::core::{Interface, Ref, implement, s, w};

use super::{is_own, program_path};
use crate::protocol::{InUseDevice, fire};

const POLL: Duration = Duration::from_secs(1);

/// How long Media Foundation has after its start to report the cameras in
/// use then; with no report by that time, none is in use.
const FIRST_REPORT: Duration = Duration::from_secs(1);

static WATCHES: Mutex<Vec<(String, Vec<InUseDevice>)>> = Mutex::new(Vec::new());

/// Whether another program streams from a camera, as the last sensor
/// report told; none before the first report.
static CAMERA: Mutex<Option<bool>> = Mutex::new(None);

/// Hears the watches in place of the last ones; answers the refused.
pub fn set(watches: Vec<(String, Vec<InUseDevice>)>) -> Vec<(String, String)> {
    static MICROPHONE: OnceLock<Result<(), String>> = OnceLock::new();
    static CAMERA: OnceLock<Result<(), String>> = OnceLock::new();
    let hears = |device| watches.iter().any(|(_, devices)| devices.contains(&device));
    let microphone = hears(InUseDevice::Microphone).then(|| MICROPHONE.get_or_init(microphone));
    let camera = hears(InUseDevice::Camera).then(|| CAMERA.get_or_init(camera));
    let mut heard = vec![];
    let mut refused = vec![];
    for (watch, devices) in watches {
        let failed = devices.iter().find_map(|device| match device {
            InUseDevice::Microphone => microphone.and_then(|started| started.as_ref().err()),
            InUseDevice::Camera => camera.and_then(|started| started.as_ref().err()),
        });
        match failed {
            Some(why) => refused.push((watch, why.clone())),
            None => heard.push((watch, devices)),
        }
    }
    *WATCHES
        .lock()
        .expect("the device-use watches are never poisoned") = heard;
    refused
}

/// Fires a device's change for every watch that hears it.
fn changed(device: InUseDevice, in_use: bool) {
    let watches = WATCHES
        .lock()
        .expect("the device-use watches are never poisoned");
    for (watch, devices) in watches.iter() {
        if devices.contains(&device) {
            fire(watch, json!({ "device": device.as_str(), "inUse": in_use }));
        }
    }
}

/// Whether a process is another program than Hearthscale's own.
fn other(pid: u32) -> bool {
    !program_path(pid).is_some_and(|path| is_own(&path))
}

/// Starts the thread that reads the capture sessions; answers once it
/// reads the audio devices.
fn microphone() -> Result<(), String> {
    let (started, result) = mpsc::channel();
    thread::spawn(move || {
        let devices: IMMDeviceEnumerator = match unsafe {
            CoInitializeEx(None, COINIT_MULTITHREADED)
                .ok()
                .and_then(|()| CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL))
        } {
            Ok(devices) => devices,
            Err(e) => {
                let _ = started.send(Err(format!(
                    "The audio devices could not be read: {}",
                    e.message()
                )));
                return;
            }
        };
        let _ = started.send(Ok(()));
        let mut last = None;
        loop {
            thread::sleep(POLL);
            let hears = WATCHES
                .lock()
                .expect("the device-use watches are never poisoned")
                .iter()
                .any(|(_, devices)| devices.contains(&InUseDevice::Microphone));
            if !hears {
                last = None;
                continue;
            }
            let Ok(now) = capturing(&devices) else {
                continue;
            };
            if last.is_some_and(|last| last != now) {
                changed(InUseDevice::Microphone, now);
            }
            last = Some(now);
        }
    });
    result.recv().expect("the thread answers its start")
}

/// Whether another program captures from some audio device now. A device
/// or a session that cannot be read, as one removed meanwhile, counts as
/// not capturing.
fn capturing(devices: &IMMDeviceEnumerator) -> windows::core::Result<bool> {
    let endpoints = unsafe { devices.EnumAudioEndpoints(eCapture, DEVICE_STATE_ACTIVE)? };
    for index in 0..unsafe { endpoints.GetCount()? } {
        if endpoint_capturing(&endpoints, index).unwrap_or(false) {
            return Ok(true);
        }
    }
    Ok(false)
}

/// Whether another program captures from one audio device now.
fn endpoint_capturing(endpoints: &IMMDeviceCollection, index: u32) -> windows::core::Result<bool> {
    unsafe {
        let manager: IAudioSessionManager2 = endpoints.Item(index)?.Activate(CLSCTX_ALL, None)?;
        let sessions = manager.GetSessionEnumerator()?;
        for index in 0..sessions.GetCount()? {
            let Ok(session) = sessions
                .GetSession(index)
                .and_then(|session| session.cast::<IAudioSessionControl2>())
            else {
                continue;
            };
            if session
                .GetState()
                .is_ok_and(|state| state == AudioSessionStateActive)
                && session.IsSystemSoundsSession() != S_OK
                && session.GetProcessId().is_ok_and(other)
            {
                return Ok(true);
            }
        }
    }
    Ok(false)
}

/// Whether Windows carries Media Foundation and its monitor of sensor
/// activity, which the helper binds at their first call.
fn media_foundation() -> bool {
    unsafe {
        LoadLibraryExW(w!("mfplat.dll"), None, LOAD_LIBRARY_SEARCH_SYSTEM32).is_ok()
            && LoadLibraryExW(w!("mfsensorgroup.dll"), None, LOAD_LIBRARY_SEARCH_SYSTEM32)
                .is_ok_and(|library| {
                    GetProcAddress(library, s!("MFCreateSensorActivityMonitor")).is_some()
                })
    }
}

/// Starts Media Foundation's monitor of sensor activity, on a thread that
/// keeps it for the life of the helper; answers once it runs.
fn camera() -> Result<(), String> {
    if !media_foundation() {
        return Err(
            "The camera's activity could not be read: this Windows has no Media \
                    Foundation, which the Media Feature Pack adds."
                .to_owned(),
        );
    }
    let (started, result) = mpsc::channel();
    thread::spawn(move || {
        let monitor = unsafe {
            CoInitializeEx(None, COINIT_MULTITHREADED)
                .ok()
                .and_then(|()| MFStartup(MF_VERSION, MFSTARTUP_FULL))
                .and_then(|()| {
                    let callback: IMFSensorActivitiesReportCallback = Reports.into();
                    MFCreateSensorActivityMonitor(&callback)
                })
                .and_then(|monitor| monitor.Start().map(|()| monitor))
        };
        match monitor {
            Ok(_monitor) => {
                let _ = started.send(Ok(()));
                thread::sleep(FIRST_REPORT);
                CAMERA
                    .lock()
                    .expect("the camera state is never poisoned")
                    .get_or_insert(false);
                loop {
                    thread::park();
                }
            }
            Err(e) => {
                let _ = started.send(Err(format!(
                    "The camera's activity could not be read: {}",
                    e.message()
                )));
            }
        }
    });
    result.recv().expect("the thread answers its start")
}

/// The receiver of the sensor reports, each of which names every camera
/// in use now.
#[implement(IMFSensorActivitiesReportCallback)]
struct Reports;

impl IMFSensorActivitiesReportCallback_Impl for Reports_Impl {
    fn OnActivitiesReport(
        &self,
        report: Ref<IMFSensorActivitiesReport>,
    ) -> windows::core::Result<()> {
        let now = streaming(report.ok()?)?;
        let mut last = CAMERA.lock().expect("the camera state is never poisoned");
        if last.is_some_and(|last| last != now) {
            changed(InUseDevice::Camera, now);
        }
        *last = Some(now);
        Ok(())
    }
}

/// Whether another program streams from some camera of a report.
fn streaming(report: &IMFSensorActivitiesReport) -> windows::core::Result<bool> {
    unsafe {
        for index in 0..report.GetCount()? {
            let camera = report.GetActivityReport(index)?;
            for index in 0..camera.GetProcessCount()? {
                let process = camera.GetProcessActivity(index)?;
                if process.GetStreamingState()?.as_bool() && other(process.GetProcessId()?) {
                    return Ok(true);
                }
            }
        }
    }
    Ok(false)
}
