//! Keys sent through a virtual keyboard made with `/dev/uinput`, which every
//! desktop takes as a keyboard of its own. A key goes by its place on the keyboard,
//! so a character goes as the place the session's layout gives it. The client types
//! and pastes through the clipboard itself and uses this for the keys.

use std::ffi::CString;
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};

use evdev::uinput::VirtualDevice;
use evdev::{AttributeSet, EventType, InputEvent, KeyCode};

use crate::protocol::answered;

pub use crate::elsewhere::input::{type_stop, type_text};

/// The name of the virtual keyboard, whose keys no hotkey hears.
pub const OWN_DEVICE: &str = "Hearthscale keys";

/// How long a desktop takes to find a new keyboard.
const NEW_DEVICE: Duration = Duration::from_millis(500);
/// How long an action waits for the person's modifiers to come up.
const KEYS_UP: Duration = Duration::from_secs(2);
/// The pause between the keys of a combination, so a program reads them in order.
const KEY_PAUSE: Duration = Duration::from_millis(12);
/// A key that types nothing. A program repeats the key pressed last, and stops when
/// it comes up, but Qt counts only a key the keymap knows, as it knows this one.
const NEUTRAL: KeyCode = KeyCode::KEY_PROG3;

static DEVICE: Mutex<Option<VirtualDevice>> = Mutex::new(None);

fn modifier(word: &str) -> Result<KeyCode, String> {
    match word {
        "ctrl" => Ok(KeyCode::KEY_LEFTCTRL),
        "shift" => Ok(KeyCode::KEY_LEFTSHIFT),
        "alt" => Ok(KeyCode::KEY_LEFTALT),
        "meta" => Ok(KeyCode::KEY_LEFTMETA),
        other => Err(format!("There is no modifier {other}.")),
    }
}

/// A key by its word or its one character, with the keys its level needs; a
/// shortcut holds Ctrl, Alt or Super with it.
fn key_of(word: &str, shortcut: bool) -> Result<(KeyCode, Vec<KeyCode>), String> {
    let named = match word {
        "enter" => Some(KeyCode::KEY_ENTER),
        "tab" => Some(KeyCode::KEY_TAB),
        "escape" => Some(KeyCode::KEY_ESC),
        "backspace" => Some(KeyCode::KEY_BACKSPACE),
        "delete" => Some(KeyCode::KEY_DELETE),
        "insert" => Some(KeyCode::KEY_INSERT),
        "space" => Some(KeyCode::KEY_SPACE),
        "up" => Some(KeyCode::KEY_UP),
        "down" => Some(KeyCode::KEY_DOWN),
        "left" => Some(KeyCode::KEY_LEFT),
        "right" => Some(KeyCode::KEY_RIGHT),
        "home" => Some(KeyCode::KEY_HOME),
        "end" => Some(KeyCode::KEY_END),
        "pageup" => Some(KeyCode::KEY_PAGEUP),
        "pagedown" => Some(KeyCode::KEY_PAGEDOWN),
        "f1" => Some(KeyCode::KEY_F1),
        "f2" => Some(KeyCode::KEY_F2),
        "f3" => Some(KeyCode::KEY_F3),
        "f4" => Some(KeyCode::KEY_F4),
        "f5" => Some(KeyCode::KEY_F5),
        "f6" => Some(KeyCode::KEY_F6),
        "f7" => Some(KeyCode::KEY_F7),
        "f8" => Some(KeyCode::KEY_F8),
        "f9" => Some(KeyCode::KEY_F9),
        "f10" => Some(KeyCode::KEY_F10),
        "f11" => Some(KeyCode::KEY_F11),
        "f12" => Some(KeyCode::KEY_F12),
        _ => None,
    };
    if let Some(key) = named {
        return Ok((key, vec![]));
    }
    let mut chars = word.chars();
    let (Some(c), None) = (chars.next(), chars.next()) else {
        return Err(format!("There is no key {word}."));
    };
    let place = super::layout::place(c, shortcut)?;
    Ok((place.key, place.held))
}

fn make_device() -> Result<VirtualDevice, String> {
    let mut keys = AttributeSet::<KeyCode>::new();
    for code in 1..=248 {
        keys.insert(KeyCode::new(code));
    }
    let device = VirtualDevice::builder()
        .and_then(|builder| builder.name(OWN_DEVICE).with_keys(&keys))
        .and_then(|builder| builder.build())
        .map_err(|e| format!("Keys cannot be sent on this device: {e}"))?;
    thread::sleep(NEW_DEVICE);
    Ok(device)
}

fn send(device: &mut VirtualDevice, key: KeyCode, down: bool) -> Result<(), String> {
    device
        .emit(&[InputEvent::new(
            EventType::KEY.0,
            key.code(),
            i32::from(down),
        )])
        .map_err(|e| format!("The key was not sent: {e}"))?;
    thread::sleep(KEY_PAUSE);
    Ok(())
}

/// Whether this session has the seat. The access goes when another session takes it, and
/// a device already open would send its keys there.
fn has_seat() -> bool {
    let path = CString::new("/dev/uinput").expect("the path holds no zero byte");
    unsafe { libc::access(path.as_ptr(), libc::W_OK) == 0 }
}

/// Makes the virtual keyboard ahead of its first key, where this user may.
pub fn stand_by() {
    thread::spawn(|| {
        let mut device = DEVICE
            .lock()
            .expect("the virtual keyboard is never poisoned");
        if device.is_none() {
            *device = make_device().ok();
        }
    });
}

/// Ends the auto-repeat of a hotkey's key, which the program in front also hears, so
/// a key held for a while does not fill a terminal.
pub fn stop_repeat() {
    thread::spawn(|| {
        let mut device = DEVICE
            .lock()
            .expect("the virtual keyboard is never poisoned");
        if let Some(device) = device.as_mut().filter(|_| has_seat()) {
            // Without the tap a program goes on repeating, and the hotkey still holds.
            let _ = send(device, NEUTRAL, true).and_then(|()| send(device, NEUTRAL, false));
        }
    });
}

fn pressed(modifiers: &[String], word: &str) -> Result<(), String> {
    if !has_seat() {
        return Err("Another session has the keyboard, so no key was sent.".to_owned());
    }
    let mut held = modifiers
        .iter()
        .map(|word| modifier(word))
        .collect::<Result<Vec<_>, _>>()?;
    let shortcut = held.iter().any(|&one| one != KeyCode::KEY_LEFTSHIFT);
    let (key, level) = key_of(word, shortcut)?;
    for one in level {
        if !held.contains(&one) {
            held.push(one);
        }
    }
    let since = Instant::now();
    while super::keys::modifiers_held() {
        if since.elapsed() > KEYS_UP {
            return Err("A key stayed down, so nothing was pressed.".to_owned());
        }
        thread::sleep(Duration::from_millis(5));
    }
    let mut device = DEVICE
        .lock()
        .expect("the virtual keyboard is never poisoned");
    if device.is_none() {
        *device = Some(make_device()?);
    }
    let device = device.as_mut().expect("it was just made");
    for &one in &held {
        send(device, one, true)?;
    }
    send(device, key, true)?;
    send(device, key, false)?;
    for &one in held.iter().rev() {
        send(device, one, false)?;
    }
    Ok(())
}

/// Presses one combination, answered when it ends.
pub fn press(id: u64, modifiers: Vec<String>, key: String, _front: i64) {
    thread::spawn(move || answered(id, pressed(&modifiers, &key)));
}
