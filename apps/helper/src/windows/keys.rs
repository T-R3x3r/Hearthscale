//! Hotkeys held down and let go, and the media keys. Each combination is
//! a system hotkey of the helper, which keeps it from the program in front
//! and tells when another program holds it. A low-level keyboard hook,
//! set only while some combination is held or the media keys are watched,
//! receives every key, passes every key on unchanged, and acts only on
//! these: the main keys and the modifiers of the held combinations,
//! `pressed` when a main key goes down, not by auto-repeat, with exactly a
//! combination's modifiers, `released` when that main key or one of those
//! modifiers comes up; and, while the media keys are watched, play/pause,
//! next track, previous track and stop, each reported once when it goes
//! down. A key-up the hook never receives, as when an elevated window or
//! the secure desktop has the keyboard, is read from the keys' state each
//! `TICK` while a main key, a media key or a combination is down: a key
//! the system no longer counts down is up. Everything here runs on the
//! `ui` thread.

use std::cell::RefCell;
use std::collections::HashSet;

use serde_json::json;
use windows::Win32::Foundation::{LPARAM, LRESULT, WPARAM};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::Input::KeyboardAndMouse::*;
use windows::Win32::UI::WindowsAndMessaging::{
    CallNextHookEx, HC_ACTION, HHOOK, KBDLLHOOKSTRUCT, KillTimer, LLKHF_UP, SetTimer,
    SetWindowsHookExW, UnhookWindowsHookEx, WH_KEYBOARD_LL,
};

use crate::protocol::{fire, media_key};

/// How often the keys' state is read while a main key or a combination is
/// down, in milliseconds.
const TICK: u32 = 100;

/// The media keys the hook reports while they are watched, by the names
/// the client reads.
const MEDIA_KEYS: [(VIRTUAL_KEY, &str); 4] = [
    (VK_MEDIA_PLAY_PAUSE, "play-pause"),
    (VK_MEDIA_NEXT_TRACK, "next"),
    (VK_MEDIA_PREV_TRACK, "previous"),
    (VK_MEDIA_STOP, "stop"),
];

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

#[derive(Debug, Default)]
struct Keys {
    held: Vec<Held>,
    hook: Option<HHOOK>,
    next_id: i32,
    /// The main keys down now, so that their auto-repeat presses nothing.
    keys_down: HashSet<u16>,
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
        let mut refused = vec![];
        for (watch, keys) in asked {
            if self.held.iter().any(|held| held.watch == watch) {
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

    /// Sets the hook while a combination is held or the media keys are
    /// watched, and takes it away otherwise.
    fn keep_hook(&mut self) -> Result<(), String> {
        let needed = !self.held.is_empty() || self.media;
        match (needed, self.hook) {
            (true, None) => self.hook = Some(hook()?),
            (false, Some(hook)) => {
                unsafe {
                    let _ = UnhookWindowsHookEx(hook);
                }
                self.hook = None;
                self.keys_down.clear();
                self.media_down.clear();
            }
            _ => {}
        }
        if !self.media {
            self.media_down.clear();
        }
        Ok(())
    }

    /// A key that went down or came up.
    fn heard(&mut self, key: VIRTUAL_KEY, up: bool) {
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
        } else if main && self.keys_down.insert(key.0) {
            let modifiers = modifiers_down();
            if let Some(held) = self.held.iter_mut().find(|held| {
                !held.down && held.combination.key == key && held.combination.modifiers == modifiers
            }) {
                held.down = true;
                fire(&held.watch, json!({ "phase": "pressed" }));
            }
        }
        self.time();
    }

    /// Lets go of the main keys and the combinations whose keys the system
    /// no longer counts down.
    fn tick(&mut self) {
        self.keys_down.retain(|&key| is_down(VIRTUAL_KEY(key)));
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
        self.time();
    }

    /// Runs the timer of the ticks while a main key, a media key or a
    /// combination is down, and stops it otherwise.
    fn time(&mut self) {
        let needed = !self.keys_down.is_empty()
            || !self.media_down.is_empty()
            || self.held.iter().any(|held| held.down);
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
        KEYS.with(|keys| {
            if let Ok(mut keys) = keys.try_borrow_mut() {
                keys.heard(key, up);
            }
        });
    }
    unsafe { CallNextHookEx(None, code, wparam, lparam) }
}

/// Whether the system counts a key down now; never while another desktop,
/// such as the secure desktop, has the keyboard.
fn is_down(key: VIRTUAL_KEY) -> bool {
    unsafe { GetAsyncKeyState(i32::from(key.0)) < 0 }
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
        modifiers |= match word.as_str() {
            "control" | "ctrl" | "commandorcontrol" | "cmdorctrl" => MOD_CONTROL,
            "alt" | "option" => MOD_ALT,
            "shift" => MOD_SHIFT,
            "command" | "cmd" | "super" | "meta" => MOD_WIN,
            _ => return Err(format!("Windows has no modifier {word} to hold.")),
        };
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
