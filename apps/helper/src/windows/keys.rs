//! Hotkeys held down and let go, and the media keys. Each combination is
//! a system hotkey of the helper, which keeps it from the program in front
//! and tells when another program holds it. A low-level keyboard hook,
//! set only while some combination or key alone is held or the media keys are watched,
//! receives every key, passes every key on unchanged, and acts only on
//! these: the main keys and the modifiers of the held combinations,
//! `pressed` when the last key of a combination goes down, not by auto-repeat,
//! with exactly the combination's modifiers, a modifier counting as last only
//! within `ROLL` of the main key, `released` when that main key or one of those
//! modifiers comes up; and, while the media keys are watched, play/pause,
//! next track, previous track and stop, each reported once when it goes
//! down. A key-up the hook never receives, as when an elevated window or
//! the secure desktop has the keyboard, is read from the keys' state each
//! `TICK` while a main key, a media key or a combination is down: a key
//! the system no longer counts down is up.
//!
//! A key alone, modifiers of one side held together and a mouse button, which
//! only a person chooses, need the hooks themselves, for the system holds no
//! hotkey of these. Each fires `pressed` once all its keys are down and
//! `released` when one comes up. A modifier passes on unchanged, so another key
//! that goes down fires `cancelled` and reaches its program as ever: Ctrl+C
//! copies, and AltGr+Q types @. A neutral key follows a modifier down, so Alt or
//! Win let go alone opens no menu and Shift switches no input method. The
//! auto-repeat of a key held from before is no key going down. A lock or spare key
//! and a mouse button are kept from the program in front, and so from the keys'
//! state: only the hook tells when they come up, and they count as let go at a tick
//! while the hooks cannot hear, for their release would go unheard. A mouse button
//! counts only with exactly its modifiers, and has a hook of its own, set only
//! while a hotkey names one. A key another program sends counts as pressed, as a
//! remapper's and a macro pad's do, and the helper's own keys carry a mark the
//! hook passes over. Everything here runs on the `ui` thread.

use std::cell::RefCell;
use std::collections::{HashMap, HashSet};
use std::thread;

use serde_json::json;
use windows::Win32::Foundation::{LPARAM, LRESULT, WPARAM};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::System::StationsAndDesktops::{
    CloseDesktop, DESKTOP_CONTROL_FLAGS, DESKTOP_READOBJECTS, OpenInputDesktop,
};
use windows::Win32::UI::Input::KeyboardAndMouse::*;
use windows::Win32::UI::WindowsAndMessaging::{
    CallNextHookEx, HC_ACTION, HHOOK, KBDLLHOOKSTRUCT, KillTimer, LLKHF_UP, MSLLHOOKSTRUCT,
    SetTimer, SetWindowsHookExW, UnhookWindowsHookEx, WH_KEYBOARD_LL, WH_MOUSE_LL, WM_MBUTTONDOWN,
    WM_MBUTTONUP, WM_XBUTTONDOWN, WM_XBUTTONUP, XBUTTON1,
};

use super::input::{OWN_KEY, in_front, takes_keys};
use crate::protocol::{fire, media_key};

/// How often the keys' state is read while a main key or a combination is
/// down, in milliseconds.
const TICK: u32 = 100;

/// How long before a modifier a main key may go down and still make one press
/// with it, in milliseconds. Fingers that press together land in any order, and a
/// main key held longer than this is typing.
const ROLL: u32 = 150;

/// The media keys the hook reports while they are watched, by the names
/// the client reads.
const MEDIA_KEYS: [(VIRTUAL_KEY, &str); 4] = [
    (VK_MEDIA_PLAY_PAUSE, "play-pause"),
    (VK_MEDIA_NEXT_TRACK, "next"),
    (VK_MEDIA_PREV_TRACK, "previous"),
    (VK_MEDIA_STOP, "stop"),
];

/// The scan code of the left Ctrl the system sends ahead of AltGr, which no
/// person pressed.
const ALT_GR_CONTROL: u32 = 0x21d;

/// A key no keyboard carries, which programs read as no key.
const NEUTRAL: VIRTUAL_KEY = VIRTUAL_KEY(0xe8);

/// A combination as the system names it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Combination {
    modifiers: HOT_KEY_MODIFIERS,
    key: VIRTUAL_KEY,
}

#[derive(Debug)]
struct Held {
    watch: String,
    keys: String,
    combination: Combination,
    /// The id of the system hotkey.
    id: i32,
    down: bool,
}

/// Keys only the hooks hold.
#[derive(Debug)]
struct Single {
    watch: String,
    keys: String,
    /// The keys that are down together.
    parts: Vec<VIRTUAL_KEY>,
    /// The modifiers a mouse button counts with, exactly.
    with: Option<HOT_KEY_MODIFIERS>,
    /// A lock or spare key or a mouse button, which the program in front does
    /// not get.
    kept: bool,
    down: bool,
    /// Another key went down with it, and `cancelled` fired.
    cancelled: bool,
}

impl Single {
    /// Whether all its keys are down, with `key` going down now.
    fn complete(&self, key: VIRTUAL_KEY) -> bool {
        self.parts.iter().all(|part| *part == key || is_down(*part))
            && self.with.is_none_or(|with| with == modifiers_down())
    }

    fn names_a_button(&self) -> bool {
        self.parts.iter().any(|part| is_button(*part))
    }
}

#[derive(Debug, Default)]
struct Keys {
    held: Vec<Held>,
    singles: Vec<Single>,
    hook: Option<HHOOK>,
    /// The hook of the mouse, while a hotkey names a button.
    mouse_hook: Option<HHOOK>,
    next_id: i32,
    /// The main keys down now, with when each went down, so that their auto-repeat
    /// presses nothing.
    keys_down: HashMap<u16, u32>,
    /// The keys and buttons a person holds, so that their auto-repeat cancels
    /// nothing.
    person_down: HashSet<u16>,
    /// Whether the media keys are reported.
    media: bool,
    /// The media keys down now, so that their auto-repeat reports nothing.
    media_down: HashSet<u16>,
    /// The timer of the ticks, while one runs.
    timer: Option<usize>,
}

thread_local! {
    static KEYS: RefCell<Keys> = RefCell::new(Keys::default());
}

/// Holds the combinations in place of the last ones; answers the refused.
/// A combination that goes while down fires nothing here: the client lets
/// go of it.
pub fn set(asked: Vec<(String, String)>) -> Vec<(String, String)> {
    KEYS.with_borrow_mut(|keys| keys.set(asked))
}

/// Reports the media keys from now on, or no more.
pub fn media(on: bool) -> Result<(), String> {
    KEYS.with_borrow_mut(|keys| keys.media(on))
}

/// Reads the keys' state at a tick of the thread's timer.
pub fn tick() {
    KEYS.with(|keys| {
        if let Ok(mut keys) = keys.try_borrow_mut() {
            keys.tick();
        }
    });
}

impl Keys {
    fn set(&mut self, asked: Vec<(String, String)>) -> Vec<(String, String)> {
        self.held.retain(|held| {
            let kept = asked
                .iter()
                .any(|(watch, keys)| *watch == held.watch && *keys == held.keys);
            if !kept {
                unsafe {
                    let _ = UnregisterHotKey(None, held.id);
                }
            }
            kept
        });
        self.singles.retain(|single| {
            asked
                .iter()
                .any(|(watch, keys)| *watch == single.watch && *keys == single.keys)
        });
        let mut refused = vec![];
        for (watch, keys) in asked {
            if self.held.iter().any(|held| held.watch == watch)
                || self.singles.iter().any(|single| single.watch == watch)
            {
                continue;
            }
            if let Some((parts, with, kept)) = single(&keys) {
                self.singles.push(Single {
                    watch,
                    keys,
                    parts,
                    with,
                    kept,
                    down: false,
                    cancelled: false,
                });
                continue;
            }
            let combination = match combination(&keys) {
                Ok(combination) => combination,
                Err(why) => {
                    refused.push((watch, why));
                    continue;
                }
            };
            self.next_id += 1;
            let id = self.next_id;
            let modifiers = combination.modifiers | MOD_NOREPEAT;
            if unsafe { RegisterHotKey(None, id, modifiers, u32::from(combination.key.0)) }.is_err()
            {
                refused.push((watch, "Another program holds these keys.".into()));
                continue;
            }
            self.held.push(Held {
                watch,
                keys,
                combination,
                id,
                down: false,
            });
        }
        if let Err(why) = self.keep_hook() {
            for held in self.held.drain(..) {
                unsafe {
                    let _ = UnregisterHotKey(None, held.id);
                }
                refused.push((held.watch, why.clone()));
            }
            for single in self.singles.drain(..) {
                refused.push((single.watch, why.clone()));
            }
        }
        self.time();
        refused
    }

    fn media(&mut self, on: bool) -> Result<(), String> {
        self.media = on;
        let hooked = self.keep_hook();
        if hooked.is_err() {
            self.media = false;
        }
        self.time();
        hooked
    }

    /// Sets the hook while a combination or a key alone is held or the media
    /// keys are watched, and takes it away otherwise.
    fn keep_hook(&mut self) -> Result<(), String> {
        let needed = !self.held.is_empty() || !self.singles.is_empty() || self.media;
        match (needed, self.hook) {
            (true, None) => self.hook = Some(hook()?),
            (false, Some(hook)) => {
                unsafe {
                    let _ = UnhookWindowsHookEx(hook);
                }
                self.hook = None;
                self.keys_down.clear();
                self.person_down.clear();
                self.media_down.clear();
            }
            _ => {}
        }
        match (
            self.singles.iter().any(Single::names_a_button),
            self.mouse_hook,
        ) {
            (true, None) => self.mouse_hook = Some(mouse_hook()?),
            (false, Some(hook)) => {
                unsafe {
                    let _ = UnhookWindowsHookEx(hook);
                }
                self.mouse_hook = None;
            }
            _ => {}
        }
        if !self.media {
            self.media_down.clear();
        }
        Ok(())
    }

    /// A key or a mouse button a person pressed or let go, for what only the
    /// hooks hold; answers whether the program in front does not get it.
    fn heard_alone(&mut self, key: VIRTUAL_KEY, up: bool) -> bool {
        let goes_down = if up {
            self.person_down.remove(&key.0);
            false
        } else {
            self.person_down.insert(key.0)
        };
        let mut kept = false;
        for single in &mut self.singles {
            if !single.parts.contains(&key) {
                if goes_down && single.down && !single.cancelled {
                    single.cancelled = true;
                    fire(&single.watch, json!({ "phase": "cancelled" }));
                }
                continue;
            }
            if up {
                kept |= single.kept && single.down;
                if single.down && !single.cancelled {
                    fire(&single.watch, json!({ "phase": "released" }));
                }
                single.down = false;
                single.cancelled = false;
                continue;
            }
            if !single.down && single.complete(key) {
                single.down = true;
                fire(&single.watch, json!({ "phase": "pressed" }));
                if !single.kept {
                    send_neutral();
                }
            }
            kept |= single.kept && single.down;
        }
        kept
    }

    /// A key that went down or came up, at a time of the system's clock.
    fn heard(&mut self, key: VIRTUAL_KEY, up: bool, at: u32) {
        if self.media
            && let Some((_, name)) = MEDIA_KEYS.iter().find(|(media, _)| *media == key)
        {
            if up {
                self.media_down.remove(&key.0);
            } else if self.media_down.insert(key.0) {
                media_key(name);
            }
        }
        let main = self.held.iter().any(|held| held.combination.key == key);
        if up {
            self.keys_down.remove(&key.0);
            for held in &mut self.held {
                let combination = held.combination;
                if held.down && (key == combination.key || lets_go(combination.modifiers, key)) {
                    held.down = false;
                    fire(&held.watch, json!({ "phase": "released" }));
                }
            }
        } else {
            let fresh = main && !self.keys_down.contains_key(&key.0);
            if fresh {
                self.keys_down.insert(key.0, at);
            }
            let going = modifier_of(key);
            if fresh || going.is_some() {
                let modifiers = modifiers_down() | going.unwrap_or_default();
                let keys_down = &self.keys_down;
                let lands = |combination: Combination| {
                    if combination.key == key {
                        return fresh;
                    }
                    going.is_some()
                        && keys_down
                            .get(&combination.key.0)
                            .is_some_and(|&since| at.wrapping_sub(since) <= ROLL)
                };
                if let Some(held) = self.held.iter_mut().find(|held| {
                    !held.down && held.combination.modifiers == modifiers && lands(held.combination)
                }) {
                    held.down = true;
                    fire(&held.watch, json!({ "phase": "pressed" }));
                }
            }
        }
        self.time();
    }

    /// Lets go of the main keys and the combinations whose keys the system
    /// no longer counts down.
    fn tick(&mut self) {
        self.keys_down.retain(|&key, _| is_down(VIRTUAL_KEY(key)));
        self.media_down.retain(|&key| is_down(VIRTUAL_KEY(key)));
        let modifiers = modifiers_down();
        for held in &mut self.held {
            let combination = held.combination;
            if held.down
                && (!is_down(combination.key)
                    || modifiers & combination.modifiers != combination.modifiers)
            {
                held.down = false;
                fire(&held.watch, json!({ "phase": "released" }));
            }
        }
        let unheard = self.singles.iter().any(|single| single.kept && single.down) && !hooks_hear();
        for single in &mut self.singles {
            let gone = if single.kept {
                unheard
            } else {
                !single.parts.iter().all(|part| is_down(*part))
            };
            if single.down && gone {
                if !single.cancelled {
                    fire(&single.watch, json!({ "phase": "released" }));
                }
                single.down = false;
                single.cancelled = false;
            }
        }
        self.time();
    }

    /// Runs the timer of the ticks while a main key, a media key or a
    /// combination is down, and stops it otherwise.
    fn time(&mut self) {
        let needed = !self.keys_down.is_empty()
            || !self.media_down.is_empty()
            || self.held.iter().any(|held| held.down)
            || self.singles.iter().any(|single| single.down);
        match (needed, self.timer) {
            (true, None) => {
                let timer = unsafe { SetTimer(None, 0, TICK, None) };
                self.timer = (timer != 0).then_some(timer);
            }
            (false, Some(timer)) => {
                unsafe {
                    let _ = KillTimer(None, timer);
                }
                self.timer = None;
            }
            _ => {}
        }
    }
}

fn hook() -> Result<HHOOK, String> {
    let module = unsafe { GetModuleHandleW(None) }.map_err(|e| e.message())?;
    unsafe { SetWindowsHookExW(WH_KEYBOARD_LL, Some(heard), Some(module.into()), 0) }
        .map_err(|e| format!("The keyboard hook could not be set: {}", e.message()))
}

unsafe extern "system" fn heard(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if code == HC_ACTION as i32 {
        let info = unsafe { &*(lparam.0 as *const KBDLLHOOKSTRUCT) };
        let key = VIRTUAL_KEY(info.vkCode as u16);
        let up = info.flags.contains(LLKHF_UP);
        let person = info.dwExtraInfo != OWN_KEY && info.scanCode != ALT_GR_CONTROL;
        let kept = KEYS.with(|keys| {
            let Ok(mut keys) = keys.try_borrow_mut() else {
                return false;
            };
            let kept = person && keys.heard_alone(key, up);
            keys.heard(key, up, info.time);
            kept
        });
        if kept {
            return LRESULT(1);
        }
    }
    unsafe { CallNextHookEx(None, code, wparam, lparam) }
}

fn mouse_hook() -> Result<HHOOK, String> {
    let module = unsafe { GetModuleHandleW(None) }.map_err(|e| e.message())?;
    unsafe { SetWindowsHookExW(WH_MOUSE_LL, Some(heard_button), Some(module.into()), 0) }
        .map_err(|e| format!("The mouse hook could not be set: {}", e.message()))
}

unsafe extern "system" fn heard_button(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if code == HC_ACTION as i32 {
        let info = unsafe { &*(lparam.0 as *const MSLLHOOKSTRUCT) };
        let side = if (info.mouseData >> 16) as u16 == XBUTTON1 {
            VK_XBUTTON1
        } else {
            VK_XBUTTON2
        };
        let button = match wparam.0 as u32 {
            WM_MBUTTONDOWN => Some((VK_MBUTTON, false)),
            WM_MBUTTONUP => Some((VK_MBUTTON, true)),
            WM_XBUTTONDOWN => Some((side, false)),
            WM_XBUTTONUP => Some((side, true)),
            _ => None,
        };
        if let Some((button, up)) = button {
            let kept = KEYS.with(|keys| {
                keys.try_borrow_mut()
                    .is_ok_and(|mut keys| keys.heard_alone(button, up))
            });
            if kept {
                return LRESULT(1);
            }
        }
    }
    unsafe { CallNextHookEx(None, code, wparam, lparam) }
}

/// Sends the neutral key, from another thread: the hook answers first, so
/// the modifier reaches the system ahead of it.
fn send_neutral() {
    thread::spawn(|| {
        let key = |flags| INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: NEUTRAL,
                    dwFlags: flags,
                    dwExtraInfo: OWN_KEY,
                    ..Default::default()
                },
            },
        };
        let keys = [key(KEYBD_EVENT_FLAGS(0)), key(KEYEVENTF_KEYUP)];
        unsafe { SendInput(&keys, size_of::<INPUT>() as i32) };
    });
}

fn sided(word: &str) -> Option<VIRTUAL_KEY> {
    match word {
        "leftcontrol" => Some(VK_LCONTROL),
        "rightcontrol" => Some(VK_RCONTROL),
        "leftshift" => Some(VK_LSHIFT),
        "rightshift" => Some(VK_RSHIFT),
        "leftalt" => Some(VK_LMENU),
        "rightalt" => Some(VK_RMENU),
        "leftsuper" => Some(VK_LWIN),
        "rightsuper" => Some(VK_RWIN),
        _ => None,
    }
}

fn is_button(key: VIRTUAL_KEY) -> bool {
    [VK_MBUTTON, VK_XBUTTON1, VK_XBUTTON2].contains(&key)
}

fn modifier(word: &str) -> Option<HOT_KEY_MODIFIERS> {
    match word {
        "control" | "ctrl" | "commandorcontrol" | "cmdorctrl" => Some(MOD_CONTROL),
        "alt" | "option" => Some(MOD_ALT),
        "shift" => Some(MOD_SHIFT),
        "command" | "cmd" | "super" | "meta" => Some(MOD_WIN),
        _ => None,
    }
}

/// Keys only the hooks hold, in the words of the platform's rule: the keys that
/// are down together, the modifiers a mouse button counts with, and whether the
/// program in front does not get them. None for keys that are a combination.
fn single(keys: &str) -> Option<(Vec<VIRTUAL_KEY>, Option<HOT_KEY_MODIFIERS>, bool)> {
    let lower = keys.to_ascii_lowercase();
    let words: Vec<&str> = lower.split('+').collect();
    let (last, held) = words.split_last()?;
    let button = match *last {
        "mouse3" => Some(VK_MBUTTON),
        "mouse4" => Some(VK_XBUTTON1),
        "mouse5" => Some(VK_XBUTTON2),
        _ => None,
    };
    if let Some(button) = button {
        let mut with = HOT_KEY_MODIFIERS(0);
        for word in held {
            with |= modifier(word)?;
        }
        return Some((vec![button], Some(with), true));
    }
    if let Some(parts) = words
        .iter()
        .map(|word| sided(word))
        .collect::<Option<Vec<_>>>()
    {
        return Some((parts, None, false));
    }
    if !held.is_empty() {
        return None;
    }
    let spare = match *last {
        "escape" => VK_ESCAPE,
        "capslock" => VK_CAPITAL,
        "numlock" => VK_NUMLOCK,
        "scrolllock" => VK_SCROLL,
        "pause" => VK_PAUSE,
        "menu" => VK_APPS,
        "insert" => VK_INSERT,
        other => {
            let number = other.strip_prefix('f')?.parse::<u16>().ok()?;
            if !(1..=24).contains(&number) {
                return None;
            }
            VIRTUAL_KEY(VK_F1.0 + number - 1)
        }
    };
    Some((vec![spare], None, true))
}

/// Whether the system counts a key down now; never while another desktop,
/// such as the secure desktop, has the keyboard.
fn is_down(key: VIRTUAL_KEY) -> bool {
    unsafe { GetAsyncKeyState(i32::from(key.0)) < 0 }
}

/// Whether the hooks hear the keyboard and the mouse now: not while the secure
/// desktop has them, or a window whose program runs above this one.
fn hooks_hear() -> bool {
    let desktop = unsafe { OpenInputDesktop(DESKTOP_CONTROL_FLAGS(0), false, DESKTOP_READOBJECTS) };
    let Ok(desktop) = desktop else {
        return false;
    };
    let _ = unsafe { CloseDesktop(desktop) };
    let front = in_front();
    front == 0 || takes_keys(front).is_ok()
}

/// The modifiers down now.
fn modifiers_down() -> HOT_KEY_MODIFIERS {
    let mut modifiers = HOT_KEY_MODIFIERS(0);
    for (keys, modifier) in [
        (&[VK_CONTROL][..], MOD_CONTROL),
        (&[VK_MENU], MOD_ALT),
        (&[VK_SHIFT], MOD_SHIFT),
        (&[VK_LWIN, VK_RWIN], MOD_WIN),
    ] {
        if keys.iter().any(|&key| is_down(key)) {
            modifiers |= modifier;
        }
    }
    modifiers
}

/// The modifier a key is.
fn modifier_of(key: VIRTUAL_KEY) -> Option<HOT_KEY_MODIFIERS> {
    match key {
        VK_LCONTROL | VK_RCONTROL | VK_CONTROL => Some(MOD_CONTROL),
        VK_LMENU | VK_RMENU | VK_MENU => Some(MOD_ALT),
        VK_LSHIFT | VK_RSHIFT | VK_SHIFT => Some(MOD_SHIFT),
        VK_LWIN | VK_RWIN => Some(MOD_WIN),
        _ => None,
    }
}

/// Whether a key coming up lets go of one of the modifiers.
fn lets_go(modifiers: HOT_KEY_MODIFIERS, key: VIRTUAL_KEY) -> bool {
    [
        (MOD_CONTROL, &[VK_LCONTROL, VK_RCONTROL, VK_CONTROL][..]),
        (MOD_ALT, &[VK_LMENU, VK_RMENU, VK_MENU]),
        (MOD_SHIFT, &[VK_LSHIFT, VK_RSHIFT, VK_SHIFT]),
        (MOD_WIN, &[VK_LWIN, VK_RWIN]),
    ]
    .iter()
    .any(|(modifier, keys)| modifiers.contains(*modifier) && keys.contains(&key))
}

/// A combination in Electron's accelerator words, such as
/// `CommandOrControl+Shift+Space`, as Windows names it.
fn combination(keys: &str) -> Result<Combination, String> {
    let words: Vec<String> = keys.split('+').map(str::to_ascii_lowercase).collect();
    let (key, modifier_words) = words
        .split_last()
        .ok_or_else(|| "These keys name no key.".to_owned())?;
    let mut modifiers = HOT_KEY_MODIFIERS(0);
    for word in modifier_words {
        modifiers |=
            modifier(word).ok_or_else(|| format!("Windows has no modifier {word} to hold."))?;
    }
    let key = match key.as_str() {
        "space" => VK_SPACE,
        "tab" => VK_TAB,
        "enter" | "return" => VK_RETURN,
        "up" => VK_UP,
        "down" => VK_DOWN,
        "left" => VK_LEFT,
        "right" => VK_RIGHT,
        "home" => VK_HOME,
        "end" => VK_END,
        "pageup" => VK_PRIOR,
        "pagedown" => VK_NEXT,
        "escape" | "esc" => VK_ESCAPE,
        "backspace" => VK_BACK,
        "delete" => VK_DELETE,
        "insert" => VK_INSERT,
        "plus" => VK_OEM_PLUS,
        word => match word.as_bytes() {
            [c @ (b'a'..=b'z' | b'0'..=b'9')] => VIRTUAL_KEY(u16::from(c.to_ascii_uppercase())),
            [b'f', number @ ..] => match std::str::from_utf8(number)
                .ok()
                .and_then(|n| n.parse::<u16>().ok())
            {
                Some(n @ 1..=24) => VIRTUAL_KEY(VK_F1.0 + n - 1),
                _ => return Err(format!("Windows has no key {word} to hold.")),
            },
            _ => return Err(format!("Windows has no key {word} to hold.")),
        },
    };
    Ok(Combination { modifiers, key })
}
