//! Keys sent to the program in front: text as Unicode key events, which
//! follow no keyboard layout, and a combination as its virtual keys. Actions
//! run one at a time in the order they were asked, on a thread of their own, so
//! the helper keeps reading its requests. An action first waits for the person's
//! modifiers to come up, or the program reads Ctrl plus the text.

use std::sync::OnceLock;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{self, Sender};
use std::thread;
use std::time::{Duration, Instant};

use windows::Win32::Foundation::{CloseHandle, HWND};
use windows::Win32::Security::{GetTokenInformation, TOKEN_ELEVATION, TOKEN_QUERY, TokenElevation};
use windows::Win32::System::Threading::{
    GetCurrentProcess, OpenProcess, OpenProcessToken, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::Input::KeyboardAndMouse::*;
use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};

use crate::protocol::answered;

/// How long an action waits for the person's modifiers to come up.
const KEYS_UP: Duration = Duration::from_secs(2);
/// How long a combination stays down: systems drop one released faster.
const CHORD_HOLD: Duration = Duration::from_millis(100);
/// How often keys that went down are let go again, when Windows refuses that.
const LIFT_TRIES: usize = 20;
/// The characters typed before a pause, so a program keeps up.
const BURST: usize = 32;
const BURST_PAUSE: Duration = Duration::from_millis(1);
/// The longest an ending helper waits for the action that runs: a paste with no
/// read holds the clipboard for eight seconds after its keys.
const SETTLE_MOST: Duration = Duration::from_secs(12);

/// The mark on every key this helper sends, by which its own hook passes
/// over them.
pub const OWN_KEY: usize = 0x4853_4b59;

/// The helper is ending, so the actions that wait do not run.
static ENDING: AtomicBool = AtomicBool::new(false);
/// Counts the stops of typing: a typing that began before one ends.
static STOPS: AtomicU64 = AtomicU64::new(0);

const MODIFIERS: [VIRTUAL_KEY; 8] = [
    VK_LCONTROL,
    VK_RCONTROL,
    VK_LSHIFT,
    VK_RSHIFT,
    VK_LMENU,
    VK_RMENU,
    VK_LWIN,
    VK_RWIN,
];

/// The named keys of a combination, and whether each is an extended key.
const NAMED: [(&str, VIRTUAL_KEY, bool); 15] = [
    ("enter", VK_RETURN, false),
    ("tab", VK_TAB, false),
    ("escape", VK_ESCAPE, false),
    ("backspace", VK_BACK, false),
    ("delete", VK_DELETE, true),
    ("insert", VK_INSERT, true),
    ("space", VK_SPACE, false),
    ("up", VK_UP, true),
    ("down", VK_DOWN, true),
    ("left", VK_LEFT, true),
    ("right", VK_RIGHT, true),
    ("home", VK_HOME, true),
    ("end", VK_END, true),
    ("pageup", VK_PRIOR, true),
    ("pagedown", VK_NEXT, true),
];

type Action = Box<dyn FnOnce() + Send>;

fn actions() -> &'static Sender<Action> {
    static ACTIONS: OnceLock<Sender<Action>> = OnceLock::new();
    ACTIONS.get_or_init(|| {
        let (actions, waiting) = mpsc::channel::<Action>();
        thread::spawn(move || {
            for action in waiting {
                if !ENDING.load(Ordering::SeqCst) {
                    action();
                }
            }
        });
        actions
    })
}

/// Runs an action after those asked before it.
pub fn in_turn(action: impl FnOnce() + Send + 'static) {
    actions()
        .send(Box::new(action))
        .expect("the thread of the actions holds the receiver");
}

/// Drops the actions that wait, and waits for the one that runs.
pub fn settle() {
    ENDING.store(true, Ordering::SeqCst);
    type_stop();
    let (done, finished) = mpsc::channel::<()>();
    in_turn(move || drop(done));
    let _ = finished.recv_timeout(SETTLE_MOST);
}

/// The window in front, by its handle; 0 where none is.
pub fn in_front() -> i64 {
    unsafe { GetForegroundWindow() }.0 as i64
}

/// Whether a process holds an elevated token; none where the token cannot
/// be read, as for a process that runs above this one.
fn elevated(process: windows::Win32::Foundation::HANDLE) -> Option<bool> {
    let mut token = Default::default();
    unsafe { OpenProcessToken(process, TOKEN_QUERY, &mut token) }.ok()?;
    let mut elevation = TOKEN_ELEVATION::default();
    let mut length = 0;
    let read = unsafe {
        GetTokenInformation(
            token,
            TokenElevation,
            Some((&raw mut elevation).cast()),
            size_of::<TOKEN_ELEVATION>() as u32,
            &mut length,
        )
    };
    let _ = unsafe { CloseHandle(token) };
    read.ok()?;
    Some(elevation.TokenIsElevated != 0)
}

/// Refuses a window whose program runs above this one, which Windows lets
/// take no keys from it and does not say so.
pub fn takes_keys(window: i64) -> Result<(), String> {
    if elevated(unsafe { GetCurrentProcess() }) == Some(true) {
        return Ok(());
    }
    let mut pid = 0;
    unsafe { GetWindowThreadProcessId(HWND(window as *mut _), Some(&mut pid)) };
    let refused = || {
        Err("The program in front runs as administrator, and Windows does not let Hearthscale type into it.".to_owned())
    };
    let Ok(process) = (unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) })
    else {
        return refused();
    };
    let above = elevated(process);
    let _ = unsafe { CloseHandle(process) };
    if above == Some(false) {
        Ok(())
    } else {
        refused()
    }
}

/// Waits for the person's modifiers to come up.
pub fn keys_up() -> Result<(), String> {
    let since = Instant::now();
    while MODIFIERS
        .iter()
        .any(|&key| unsafe { GetAsyncKeyState(i32::from(key.0)) } < 0)
    {
        if since.elapsed() > KEYS_UP {
            return Err("A key stayed down, so nothing was typed.".into());
        }
        thread::sleep(Duration::from_millis(5));
    }
    Ok(())
}

/// Checks that `front` is still in front and takes keys, with the
/// person's modifiers up.
pub fn ready(front: i64) -> Result<(), String> {
    if front == 0 {
        return Err("No window is in front to type into.".into());
    }
    takes_keys(front)?;
    keys_up()?;
    if in_front() != front {
        return Err("The window in front changed, so nothing was typed.".into());
    }
    Ok(())
}

fn key(key: VIRTUAL_KEY, extended: bool, up: bool) -> INPUT {
    let mut flags = KEYBD_EVENT_FLAGS(0);
    if extended {
        flags |= KEYEVENTF_EXTENDEDKEY;
    }
    if up {
        flags |= KEYEVENTF_KEYUP;
    }
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: key,
                dwFlags: flags,
                dwExtraInfo: OWN_KEY,
                ..Default::default()
            },
        },
    }
}

fn unit(unit: u16, up: bool) -> INPUT {
    let mut flags = KEYEVENTF_UNICODE;
    if up {
        flags |= KEYEVENTF_KEYUP;
    }
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wScan: unit,
                dwFlags: flags,
                dwExtraInfo: OWN_KEY,
                ..Default::default()
            },
        },
    }
}

fn send(keys: &[INPUT]) -> Result<(), String> {
    let sent = unsafe { SendInput(keys, size_of::<INPUT>() as i32) };
    if sent as usize == keys.len() {
        Ok(())
    } else {
        Err("Windows did not take the keys.".into())
    }
}

/// The key events of one character: a line break and a tab as their keys,
/// any other as Unicode.
fn keys_of(character: char) -> Vec<INPUT> {
    match character {
        '\r' => vec![],
        '\n' => vec![key(VK_RETURN, false, false), key(VK_RETURN, false, true)],
        '\t' => vec![key(VK_TAB, false, false), key(VK_TAB, false, true)],
        other => {
            let mut units = [0; 2];
            let units = other.encode_utf16(&mut units);
            let down = units.iter().map(|&u| unit(u, false));
            let up = units.iter().map(|&u| unit(u, true));
            down.chain(up).collect()
        }
    }
}

fn typed(text: &str, front: i64, began: u64) -> Result<(), String> {
    ready(front)?;
    for (at, character) in text.chars().enumerate() {
        if STOPS.load(Ordering::SeqCst) != began {
            return Err("The typing stopped.".into());
        }
        if in_front() != front {
            return Err("The window in front changed, so the typing stopped.".into());
        }
        send(&keys_of(character))?;
        if at % BURST == BURST - 1 {
            thread::sleep(BURST_PAUSE);
            keys_up()?;
        }
    }
    Ok(())
}

/// Types text into the window `front`, and answers when it ends.
pub fn type_text(id: u64, text: String, front: i64) {
    let began = STOPS.load(Ordering::SeqCst);
    in_turn(move || answered(id, typed(&text, front, began)));
}

/// Ends the typing that runs or waits.
pub fn type_stop() {
    STOPS.fetch_add(1, Ordering::SeqCst);
}

/// A combination's key with the modifiers it needs on this keyboard
/// layout; none for a character no key of the layout carries.
fn key_of(word: &str) -> Option<(VIRTUAL_KEY, bool, Vec<VIRTUAL_KEY>)> {
    if let Some(&(_, key, extended)) = NAMED.iter().find(|(name, ..)| *name == word) {
        return Some((key, extended, vec![]));
    }
    if let Some(number) = word.strip_prefix('f').and_then(|n| n.parse::<u16>().ok())
        && (1..=12).contains(&number)
    {
        return Some((VIRTUAL_KEY(VK_F1.0 + number - 1), false, vec![]));
    }
    let mut units = word.encode_utf16();
    let (Some(first), None) = (units.next(), units.next()) else {
        return None;
    };
    let scanned = unsafe { VkKeyScanW(first) };
    if scanned == -1 {
        return None;
    }
    let state = (scanned >> 8) as u8;
    let needed = [(1, VK_SHIFT), (2, VK_CONTROL), (4, VK_MENU)]
        .into_iter()
        .filter(|(bit, _)| state & bit != 0)
        .map(|(_, key)| key)
        .collect();
    Some((VIRTUAL_KEY((scanned & 0xff) as u16), false, needed))
}

fn modifier(word: &str) -> Result<VIRTUAL_KEY, String> {
    match word {
        "ctrl" => Ok(VK_CONTROL),
        "shift" => Ok(VK_SHIFT),
        "alt" => Ok(VK_MENU),
        "meta" => Ok(VK_LWIN),
        other => Err(format!("\"{other}\" is not ctrl, shift, alt or meta")),
    }
}

/// Holds the modifiers, presses the key and lets go of them.
pub fn chord(
    modifiers: &[VIRTUAL_KEY],
    pressed: VIRTUAL_KEY,
    extended: bool,
) -> Result<(), String> {
    let mut down: Vec<INPUT> = modifiers.iter().map(|&m| key(m, false, false)).collect();
    down.push(key(pressed, extended, false));
    let mut up = vec![key(pressed, extended, true)];
    up.extend(modifiers.iter().rev().map(|&m| key(m, false, true)));
    send(&down)?;
    if !modifiers.is_empty() {
        thread::sleep(CHORD_HOLD);
    }
    let mut lifted = send(&up);
    for _ in 0..LIFT_TRIES {
        if lifted.is_ok() {
            break;
        }
        thread::sleep(CHORD_HOLD);
        lifted = send(&up);
    }
    lifted
}

fn pressed(modifiers: &[String], word: &str, front: i64) -> Result<(), String> {
    ready(front)?;
    let mut held = modifiers
        .iter()
        .map(|word| modifier(word))
        .collect::<Result<Vec<_>, _>>()?;
    let Some((pressed, extended, needed)) = key_of(word) else {
        if held.is_empty() {
            return word
                .chars()
                .try_for_each(|character| send(&keys_of(character)));
        }
        return Err(format!("This keyboard layout has no key for \"{word}\"."));
    };
    for need in needed {
        if !held.contains(&need) {
            held.push(need);
        }
    }
    chord(&held, pressed, extended)
}

/// Presses one combination, and answers when it ends.
pub fn press(id: u64, modifiers: Vec<String>, word: String, front: i64) {
    in_turn(move || answered(id, pressed(&modifiers, &word, front)));
}
