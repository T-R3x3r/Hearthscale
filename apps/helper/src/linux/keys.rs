//! Hotkeys read from `/dev/input/event*`, on X11 and on Wayland alike. A reader
//! consumes nothing, so every key also reaches the program in front, once: a hotkey
//! that fires ends the key's auto-repeat there. Devices are open only while a hotkey
//! is watched. They are looked for again each second, so
//! a keyboard plugged in later counts, and a device whose access went, as when the
//! seat moves to another session, is closed at once: an open device would go on
//! reading. While a key counts as down, the devices' own state is read each `TICK`,
//! so a key-up lost to a suspend or a seat switch lets go.
//!
//! A combination fires `pressed` when its last key goes down, with exactly its
//! modifiers, a modifier counting as last only within `ROLL` of the main key, and
//! `released` when one of its keys comes up. One key alone, modifiers of one side
//! together and a mouse button fire `pressed` once all their keys are down,
//! `released` when one comes up, and `cancelled` when another key goes down.

use std::collections::{HashMap, HashSet};
use std::ffi::CString;
use std::fs;
use std::os::fd::{AsRawFd, FromRawFd, OwnedFd, RawFd};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::OnceLock;
use std::sync::mpsc::{self, Receiver, Sender};
use std::thread;
use std::time::{Duration, Instant, UNIX_EPOCH};

use evdev::{Device, EventSummary, KeyCode};
use serde_json::json;

use super::input::{OWN_DEVICE, stand_by, stop_repeat};
use crate::protocol::fire;

/// How often the devices are looked for again.
const RESCAN: Duration = Duration::from_secs(1);
/// How often the devices' state is read while a key counts as down.
const TICK: Duration = Duration::from_millis(100);
/// How long before a modifier a main key may go down and still make one press
/// with it, in milliseconds. Fingers that press together land in any order, and a
/// main key held longer than this is typing.
const ROLL: u64 = 150;

const CONTROL: u8 = 1;
const ALT: u8 = 2;
const SHIFT: u8 = 4;
const SUPER: u8 = 8;

const BUTTONS: [KeyCode; 3] = [KeyCode::BTN_MIDDLE, KeyCode::BTN_SIDE, KeyCode::BTN_EXTRA];

struct Combination {
    watch: String,
    keys: String,
    modifiers: u8,
    key: KeyCode,
    down: bool,
}

/// Keys that count alone.
struct Single {
    watch: String,
    keys: String,
    parts: Vec<KeyCode>,
    /// The modifiers a mouse button counts with, exactly.
    with: Option<u8>,
    down: bool,
    cancelled: bool,
}

struct Open {
    device: Device,
    path: PathBuf,
    /// The keys down on this device.
    down: HashSet<u16>,
}

#[derive(Default)]
struct Keys {
    combinations: Vec<Combination>,
    singles: Vec<Single>,
    open: Vec<Open>,
    /// The keys down on any device, with when each went down, in milliseconds.
    down: HashMap<u16, u64>,
}

enum Order {
    Set(Vec<Asked>),
}

enum Asked {
    Combination {
        watch: String,
        keys: String,
        modifiers: u8,
        key: KeyCode,
    },
    Single {
        watch: String,
        keys: String,
        parts: Vec<KeyCode>,
        with: Option<u8>,
    },
}

/// The thread that reads the devices, and the pipe that wakes it for an order.
fn reader() -> &'static (Sender<Order>, OwnedFd) {
    static READER: OnceLock<(Sender<Order>, OwnedFd)> = OnceLock::new();
    READER.get_or_init(|| {
        let (orders, heard) = mpsc::channel();
        let mut ends = [0; 2];
        // A helper with no pipe could hear no hotkey, and a process out of
        // descriptors has no other way to tell it.
        assert_eq!(unsafe { libc::pipe(ends.as_mut_ptr()) }, 0, "no pipe");
        let wake = unsafe { OwnedFd::from_raw_fd(ends[0]) };
        let waker = unsafe { OwnedFd::from_raw_fd(ends[1]) };
        thread::spawn(move || run(heard, wake));
        (orders, waker)
    })
}

/// Holds the keys in place of the last ones; answers the refused.
pub fn set(asked: Vec<(String, String)>) -> Vec<(String, String)> {
    let mut refused = vec![];
    let mut taken = vec![];
    for (watch, keys) in asked {
        match parse(&watch, &keys) {
            Ok(one) => taken.push(one),
            Err(why) => refused.push((watch, why)),
        }
    }
    if !taken.is_empty() {
        stand_by();
    }
    let (orders, waker) = reader();
    // The reader thread ends only with the process.
    let _ = orders.send(Order::Set(taken));
    unsafe { libc::write(waker.as_raw_fd(), [0u8].as_ptr().cast(), 1) };
    refused
}

fn event_files() -> Vec<PathBuf> {
    let Ok(entries) = fs::read_dir("/dev/input") else {
        return vec![];
    };
    entries
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| {
            path.file_name()
                .and_then(|name| name.to_str())
                .is_some_and(|name| name.starts_with("event"))
        })
        .collect()
}

fn readable(path: &Path) -> bool {
    let Some(path) = path.to_str().and_then(|path| CString::new(path).ok()) else {
        return false;
    };
    unsafe { libc::access(path.as_ptr(), libc::R_OK) == 0 }
}

fn is_keyboard(device: &Device) -> bool {
    device.supported_keys().is_some_and(|keys| {
        keys.contains(KeyCode::KEY_A)
            || keys.contains(KeyCode::KEY_ENTER)
            || keys.contains(KeyCode::KEY_SPACE)
    }) && device.name() != Some(OWN_DEVICE)
}

/// Whether a keyboard holds a modifier now, which the virtual keyboard's keys would come
/// together with.
pub fn modifiers_held() -> bool {
    event_files().iter().any(|path| {
        readable(path)
            && Device::open(path).is_ok_and(|device| {
                is_keyboard(&device)
                    && device
                        .get_key_state()
                        .is_ok_and(|state| state.iter().any(|key| modifier_of(key) != 0))
            })
    })
}

fn run(orders: Receiver<Order>, wake: OwnedFd) {
    let mut keys = Keys::default();
    let mut last_scan = Instant::now() - RESCAN;
    loop {
        while let Ok(Order::Set(asked)) = orders.try_recv() {
            keys.set(asked);
            last_scan = Instant::now() - RESCAN;
        }
        let watching = !keys.combinations.is_empty() || !keys.singles.is_empty();
        if !watching {
            keys.close_all();
        } else if last_scan.elapsed() >= RESCAN {
            keys.scan();
            last_scan = Instant::now();
        }
        let timeout = if !watching {
            -1
        } else if keys.down.is_empty() {
            RESCAN.as_millis() as i32
        } else {
            TICK.as_millis() as i32
        };
        let mut fds: Vec<libc::pollfd> = keys
            .open
            .iter()
            .map(|open| pollfd(open.device.as_raw_fd()))
            .collect();
        fds.push(pollfd(wake.as_raw_fd()));
        let woke = unsafe { libc::poll(fds.as_mut_ptr(), fds.len() as libc::nfds_t, timeout) };
        if woke < 0 {
            continue;
        }
        let (wake_fd, device_fds) = fds.split_last().expect("the wake pipe is always polled");
        if wake_fd.revents != 0 {
            let mut drained = [0u8; 64];
            unsafe { libc::read(wake.as_raw_fd(), drained.as_mut_ptr().cast(), drained.len()) };
        }
        let ready: Vec<usize> = device_fds
            .iter()
            .enumerate()
            .filter(|(_, fd)| fd.revents != 0)
            .map(|(at, _)| at)
            .collect();
        keys.read(&ready);
        if !keys.down.is_empty() {
            // The state may already show what the events that wait have yet to tell.
            let every: Vec<usize> = (0..keys.open.len()).collect();
            keys.read(&every);
            keys.tick();
        }
    }
}

fn pollfd(fd: RawFd) -> libc::pollfd {
    libc::pollfd {
        fd,
        events: libc::POLLIN,
        revents: 0,
    }
}

fn counts(key: u16) -> bool {
    !(0x100..0x160).contains(&key) || BUTTONS.iter().any(|button| button.code() == key)
}

impl Keys {
    fn set(&mut self, asked: Vec<Asked>) {
        let mut combinations = vec![];
        let mut singles = vec![];
        for one in asked {
            match one {
                Asked::Combination {
                    watch,
                    keys,
                    modifiers,
                    key,
                } => {
                    let was = self
                        .combinations
                        .iter()
                        .find(|held| held.watch == watch && held.keys == keys);
                    let down = was.is_some_and(|held| held.down);
                    combinations.push(Combination {
                        watch,
                        keys,
                        modifiers,
                        key,
                        down,
                    });
                }
                Asked::Single {
                    watch,
                    keys,
                    parts,
                    with,
                } => {
                    let was = self
                        .singles
                        .iter()
                        .find(|held| held.watch == watch && held.keys == keys);
                    let (down, cancelled) = was.map_or((false, false), |h| (h.down, h.cancelled));
                    singles.push(Single {
                        watch,
                        keys,
                        parts,
                        with,
                        down,
                        cancelled,
                    });
                }
            }
        }
        self.combinations = combinations;
        self.singles = singles;
    }

    fn names_a_button(&self) -> bool {
        self.singles
            .iter()
            .any(|single| single.parts.iter().any(|part| BUTTONS.contains(part)))
    }

    fn close_all(&mut self) {
        self.open.clear();
        self.down.clear();
    }

    /// Closes the devices this process may no longer read and opens the new ones.
    fn scan(&mut self) {
        let mut at = 0;
        while at < self.open.len() {
            if readable(&self.open[at].path) {
                at += 1;
            } else {
                self.lose(at);
            }
        }
        let buttons = self.names_a_button();
        for path in event_files() {
            if self.open.iter().any(|open| open.path == path) || !readable(&path) {
                continue;
            }
            let Ok(device) = Device::open(&path) else {
                continue;
            };
            let wanted = is_keyboard(&device)
                || (buttons
                    && device.name() != Some(OWN_DEVICE)
                    && device
                        .supported_keys()
                        .is_some_and(|keys| BUTTONS.iter().any(|button| keys.contains(*button))));
            if wanted && device.set_nonblocking(true).is_ok() {
                self.open.push(Open {
                    device,
                    path,
                    down: HashSet::new(),
                });
            }
        }
    }

    /// A device is gone, so the keys only it held are up.
    fn lose(&mut self, at: usize) {
        let gone = self.open.remove(at);
        for key in gone.down {
            self.lift(key);
        }
    }

    fn lift(&mut self, key: u16) {
        if self.open.iter().any(|open| open.down.contains(&key)) {
            return;
        }
        self.heard(KeyCode::new(key), true, now());
    }

    fn read(&mut self, ready: &[usize]) {
        let mut lost = vec![];
        for &at in ready {
            let Some(open) = self.open.get_mut(at) else {
                continue;
            };
            let mut heard = vec![];
            match open.device.fetch_events() {
                Ok(events) => {
                    for event in events {
                        if let EventSummary::Key(_, key, value) = event.destructure()
                            && value != 2
                            && counts(key.code())
                        {
                            let at_ms = event
                                .timestamp()
                                .duration_since(UNIX_EPOCH)
                                .map_or(0, |since| since.as_millis() as u64);
                            heard.push((key, value == 0, at_ms));
                        }
                    }
                }
                Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {}
                Err(_) => lost.push(at),
            }
            for (key, up, at_ms) in heard {
                let open = &mut self.open[at];
                let changed = if up {
                    open.down.remove(&key.code())
                } else {
                    open.down.insert(key.code())
                };
                let elsewhere = self
                    .open
                    .iter()
                    .enumerate()
                    .any(|(other, open)| other != at && open.down.contains(&key.code()));
                if changed && !elsewhere {
                    self.heard(key, up, at_ms);
                }
            }
        }
        for at in lost.into_iter().rev() {
            self.lose(at);
        }
    }

    /// Lets go of the keys the devices themselves no longer count down.
    fn tick(&mut self) {
        let mut held: Vec<(usize, u16)> = vec![];
        for (at, open) in self.open.iter().enumerate() {
            let Ok(state) = open.device.get_key_state() else {
                continue;
            };
            for &key in &open.down {
                if !state.contains(KeyCode::new(key)) {
                    held.push((at, key));
                }
            }
        }
        for (at, key) in held {
            self.open[at].down.remove(&key);
            self.lift(key);
        }
    }

    fn modifiers_down(&self) -> u8 {
        self.down
            .keys()
            .fold(0, |all, &key| all | modifier_of(KeyCode::new(key)))
    }

    /// A key that went down or came up on the keyboards as one.
    fn heard(&mut self, key: KeyCode, up: bool, at: u64) {
        if up {
            self.down.remove(&key.code());
        } else {
            self.down.insert(key.code(), at);
        }
        let modifiers = self.modifiers_down();
        let down = &self.down;
        for single in &mut self.singles {
            if !single.parts.contains(&key) {
                if !up && single.down && !single.cancelled {
                    single.cancelled = true;
                    fire(&single.watch, json!({ "phase": "cancelled" }));
                }
                continue;
            }
            if up {
                if single.down && !single.cancelled {
                    fire(&single.watch, json!({ "phase": "released" }));
                }
                single.down = false;
                single.cancelled = false;
            } else if !single.down
                && single
                    .parts
                    .iter()
                    .all(|part| down.contains_key(&part.code()))
                && single.with.is_none_or(|with| with == modifiers)
                && !locked()
            {
                single.down = true;
                fire(&single.watch, json!({ "phase": "pressed" }));
                if repeats(key) {
                    stop_repeat();
                }
            }
        }
        let going = modifier_of(key);
        for combination in &mut self.combinations {
            if up {
                if combination.down
                    && (key == combination.key || going & combination.modifiers != 0)
                {
                    combination.down = false;
                    fire(&combination.watch, json!({ "phase": "released" }));
                }
                continue;
            }
            let lands = key == combination.key
                || (going != 0
                    && down
                        .get(&combination.key.code())
                        .is_some_and(|&since| at.saturating_sub(since) <= ROLL));
            if !combination.down
                && lands
                && combination.modifiers == modifiers
                && down.contains_key(&combination.key.code())
                && !locked()
            {
                combination.down = true;
                fire(&combination.watch, json!({ "phase": "pressed" }));
                stop_repeat();
            }
        }
    }
}

/// Whether the session is locked, whose keys are the lock screen's and no hotkey's.
fn locked() -> bool {
    Command::new("busctl")
        .args([
            "--system",
            "get-property",
            "org.freedesktop.login1",
            "/org/freedesktop/login1/session/auto",
            "org.freedesktop.login1.Session",
            "LockedHint",
        ])
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()
        .is_ok_and(|output| String::from_utf8_lossy(&output.stdout).trim() == "b true")
}

/// Whether a program repeats this key while it is held.
fn repeats(key: KeyCode) -> bool {
    modifier_of(key) == 0 && !BUTTONS.contains(&key)
}

fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |since| since.as_millis() as u64)
}

fn modifier_of(key: KeyCode) -> u8 {
    match key {
        KeyCode::KEY_LEFTCTRL | KeyCode::KEY_RIGHTCTRL => CONTROL,
        KeyCode::KEY_LEFTALT | KeyCode::KEY_RIGHTALT => ALT,
        KeyCode::KEY_LEFTSHIFT | KeyCode::KEY_RIGHTSHIFT => SHIFT,
        KeyCode::KEY_LEFTMETA | KeyCode::KEY_RIGHTMETA => SUPER,
        _ => 0,
    }
}

fn modifier_word(word: &str) -> Option<u8> {
    match word {
        "control" | "ctrl" | "commandorcontrol" | "cmdorctrl" => Some(CONTROL),
        "alt" | "option" => Some(ALT),
        "shift" => Some(SHIFT),
        "command" | "cmd" | "super" | "meta" => Some(SUPER),
        _ => None,
    }
}

fn sided(word: &str) -> Option<KeyCode> {
    match word {
        "leftcontrol" => Some(KeyCode::KEY_LEFTCTRL),
        "rightcontrol" => Some(KeyCode::KEY_RIGHTCTRL),
        "leftshift" => Some(KeyCode::KEY_LEFTSHIFT),
        "rightshift" => Some(KeyCode::KEY_RIGHTSHIFT),
        "leftalt" => Some(KeyCode::KEY_LEFTALT),
        "rightalt" => Some(KeyCode::KEY_RIGHTALT),
        "leftsuper" => Some(KeyCode::KEY_LEFTMETA),
        "rightsuper" => Some(KeyCode::KEY_RIGHTMETA),
        _ => None,
    }
}

fn function_key(word: &str) -> Option<KeyCode> {
    let number = word.strip_prefix('f')?.parse::<u16>().ok()?;
    let code = match number {
        1..=10 => KeyCode::KEY_F1.code() + number - 1,
        11 => KeyCode::KEY_F11.code(),
        12 => KeyCode::KEY_F12.code(),
        13..=24 => KeyCode::KEY_F13.code() + number - 13,
        _ => return None,
    };
    Some(KeyCode::new(code))
}

const LETTERS: [KeyCode; 26] = [
    KeyCode::KEY_A,
    KeyCode::KEY_B,
    KeyCode::KEY_C,
    KeyCode::KEY_D,
    KeyCode::KEY_E,
    KeyCode::KEY_F,
    KeyCode::KEY_G,
    KeyCode::KEY_H,
    KeyCode::KEY_I,
    KeyCode::KEY_J,
    KeyCode::KEY_K,
    KeyCode::KEY_L,
    KeyCode::KEY_M,
    KeyCode::KEY_N,
    KeyCode::KEY_O,
    KeyCode::KEY_P,
    KeyCode::KEY_Q,
    KeyCode::KEY_R,
    KeyCode::KEY_S,
    KeyCode::KEY_T,
    KeyCode::KEY_U,
    KeyCode::KEY_V,
    KeyCode::KEY_W,
    KeyCode::KEY_X,
    KeyCode::KEY_Y,
    KeyCode::KEY_Z,
];

const DIGITS: [KeyCode; 10] = [
    KeyCode::KEY_0,
    KeyCode::KEY_1,
    KeyCode::KEY_2,
    KeyCode::KEY_3,
    KeyCode::KEY_4,
    KeyCode::KEY_5,
    KeyCode::KEY_6,
    KeyCode::KEY_7,
    KeyCode::KEY_8,
    KeyCode::KEY_9,
];

/// A letter's key, from its lowercase byte.
fn letter(c: u8) -> KeyCode {
    LETTERS[usize::from(c - b'a')]
}

/// A digit's key, from its byte.
fn digit(c: u8) -> KeyCode {
    DIGITS[usize::from(c - b'0')]
}

/// A key by its word, at its place on the keyboard.
fn main_key(word: &str) -> Option<KeyCode> {
    if let Some(key) = function_key(word) {
        return Some(key);
    }
    Some(match word {
        "space" => KeyCode::KEY_SPACE,
        "tab" => KeyCode::KEY_TAB,
        "enter" | "return" => KeyCode::KEY_ENTER,
        "up" => KeyCode::KEY_UP,
        "down" => KeyCode::KEY_DOWN,
        "left" => KeyCode::KEY_LEFT,
        "right" => KeyCode::KEY_RIGHT,
        "home" => KeyCode::KEY_HOME,
        "end" => KeyCode::KEY_END,
        "pageup" => KeyCode::KEY_PAGEUP,
        "pagedown" => KeyCode::KEY_PAGEDOWN,
        "escape" | "esc" => KeyCode::KEY_ESC,
        "backspace" => KeyCode::KEY_BACKSPACE,
        "delete" => KeyCode::KEY_DELETE,
        "insert" => KeyCode::KEY_INSERT,
        "plus" => KeyCode::KEY_EQUAL,
        word => match word.as_bytes() {
            [c @ b'a'..=b'z'] => letter(*c),
            [c @ b'0'..=b'9'] => digit(*c),
            _ => return None,
        },
    })
}

/// One hotkey in the words of the platform's rule.
fn parse(watch: &str, keys: &str) -> Result<Asked, String> {
    let lower = keys.to_ascii_lowercase();
    let words: Vec<&str> = lower.split('+').collect();
    let (last, held) = words
        .split_last()
        .ok_or_else(|| "These keys name no key.".to_owned())?;
    let button = match *last {
        "mouse3" => Some(KeyCode::BTN_MIDDLE),
        "mouse4" => Some(KeyCode::BTN_SIDE),
        "mouse5" => Some(KeyCode::BTN_EXTRA),
        _ => None,
    };
    let single = |parts: Vec<KeyCode>, with: Option<u8>| Asked::Single {
        watch: watch.to_owned(),
        keys: keys.to_owned(),
        parts,
        with,
    };
    if let Some(button) = button {
        let mut with = 0;
        for word in held {
            with |= modifier_word(word).ok_or_else(|| format!("Linux has no modifier {word}."))?;
        }
        return Ok(single(vec![button], Some(with)));
    }
    if let Some(parts) = words
        .iter()
        .map(|word| sided(word))
        .collect::<Option<Vec<_>>>()
    {
        return Ok(single(parts, None));
    }
    if held.is_empty() {
        let spare = match *last {
            "escape" => Some(KeyCode::KEY_ESC),
            "capslock" => Some(KeyCode::KEY_CAPSLOCK),
            "numlock" => Some(KeyCode::KEY_NUMLOCK),
            "scrolllock" => Some(KeyCode::KEY_SCROLLLOCK),
            "pause" => Some(KeyCode::KEY_PAUSE),
            "menu" => Some(KeyCode::KEY_COMPOSE),
            "insert" => Some(KeyCode::KEY_INSERT),
            other => function_key(other),
        };
        if let Some(spare) = spare {
            return Ok(single(vec![spare], None));
        }
    }
    let mut modifiers = 0;
    for word in held {
        modifiers |= modifier_word(word).ok_or_else(|| format!("Linux has no modifier {word}."))?;
    }
    let key = main_key(last).ok_or_else(|| format!("Linux has no key {last} to hear."))?;
    Ok(Asked::Combination {
        watch: watch.to_owned(),
        keys: keys.to_owned(),
        modifiers,
        key,
    })
}
