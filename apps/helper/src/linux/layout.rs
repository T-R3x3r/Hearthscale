//! The keyboard layout of the session, read from XWayland, which holds the layout
//! of the desktop. A virtual keyboard sends a key by its place, and the desktop
//! reads the place through this layout, so a character goes as the place that
//! carries it in the group in use, with the keys that reach its level. XWayland
//! learns the group in use only while one of its windows has the focus, so the
//! group is read from GNOME and KDE where they run.

use std::env;
use std::process::Command;

use evdev::KeyCode;
use x11rb::connection::Connection;
use x11rb::protocol::xkb::{ConnectionExt as _, ID, KeySymMap, KeyType, MapPart};
use x11rb::protocol::xproto::ModMask;
use x11rb::rust_connection::RustConnection;

/// The keysyms of the keys that shift another key to a higher level.
const LEVEL_SHIFTS: [u32; 4] = [0xffe1, 0xffe2, 0xfe03, 0xfe11];

/// The X keycode of a key is its evdev code and 8.
const X_OFFSET: u8 = 8;

const NO_LAYOUT: &str = "The keyboard layout cannot be read without XWayland.";

/// A character's key, and the keys held with it to reach its level.
pub struct Place {
    pub key: KeyCode,
    pub held: Vec<KeyCode>,
}

/// GNOME puts at most three layouts in one keymap.
const GNOME_GROUPS: usize = 3;

/// The keysym of one character: Latin-1 as itself, the rest as Unicode.
fn keysym(c: char) -> u32 {
    let point = u32::from(c);
    if (0x20..=0x7e).contains(&point) || (0xa0..=0xff).contains(&point) {
        point
    } else {
        0x0100_0000 | point
    }
}

struct Layout {
    first: u8,
    keys: Vec<KeySymMap>,
    types: Vec<KeyType>,
    modmap: Vec<(u8, u16)>,
    group: usize,
}

impl Layout {
    fn read() -> Result<Layout, String> {
        let failed = |e: &dyn std::fmt::Display| format!("The keyboard layout was not read: {e}");
        let (x, _) = RustConnection::connect(None).map_err(|_| NO_LAYOUT.to_owned())?;
        let device = u16::from(ID::USE_CORE_KBD);
        let used = x
            .xkb_use_extension(1, 0)
            .map_err(|e| failed(&e))?
            .reply()
            .map_err(|e| failed(&e))?;
        if !used.supported {
            return Err(NO_LAYOUT.to_owned());
        }
        let state = x
            .xkb_get_state(device)
            .map_err(|e| failed(&e))?
            .reply()
            .map_err(|e| failed(&e))?;
        let parts = MapPart::KEY_TYPES | MapPart::KEY_SYMS | MapPart::MODIFIER_MAP;
        let map = x
            .xkb_get_map(
                device,
                parts,
                MapPart::from(0u16),
                0,
                0,
                0,
                0,
                0,
                0,
                0,
                0,
                0u16.into(),
                0,
                0,
                0,
                0,
                0,
                0,
            )
            .map_err(|e| failed(&e))?
            .reply()
            .map_err(|e| failed(&e))?;
        let _ = x.flush();
        Ok(Layout {
            first: map.first_key_sym,
            keys: map.map.syms_rtrn.unwrap_or_default(),
            types: map.map.types_rtrn.unwrap_or_default(),
            modmap: map
                .map
                .modmap_rtrn
                .unwrap_or_default()
                .into_iter()
                .map(|one| (one.keycode, u16::from(one.mods)))
                .collect(),
            group: desktop_group().unwrap_or_else(|| usize::from(u8::from(state.group))),
        })
    }

    /// The keysym a key gives at a level of a group, its group wrapped into
    /// the groups it has.
    fn sym(&self, code: u8, group: usize, level: usize) -> Option<u32> {
        let key = self.keys.get(usize::from(code.checked_sub(self.first)?))?;
        let groups = usize::from(key.group_info & 0x0f);
        if groups == 0 || level >= usize::from(key.width) {
            return None;
        }
        key.syms
            .get((group % groups) * usize::from(key.width) + level)
            .copied()
    }

    /// The modifiers that reach a level of a key in a group; none where only a
    /// lock reaches it.
    fn modifiers(&self, key: &KeySymMap, group: usize, level: usize) -> Option<u16> {
        if level == 0 {
            return Some(0);
        }
        let kind = self.types.get(usize::from(key.kt_index[group]))?;
        kind.map
            .iter()
            .filter(|entry| entry.active && usize::from(entry.level) == level)
            .map(|entry| u16::from(entry.mods_mask))
            .filter(|mask| mask & u16::from(ModMask::LOCK) == 0)
            .min_by_key(|mask| mask.count_ones())
    }

    /// The key that sets one modifier: Shift, or a key in the modifier map that
    /// shifts a level.
    fn modifier_key(&self, bit: u16) -> Option<KeyCode> {
        if bit == u16::from(ModMask::SHIFT) {
            return Some(KeyCode::KEY_LEFTSHIFT);
        }
        self.modmap
            .iter()
            .filter(|(_, mods)| mods & bit != 0)
            .map(|&(code, _)| code)
            .find(|&code| {
                self.sym(code, self.group, 0)
                    .is_some_and(|sym| LEVEL_SHIFTS.contains(&sym))
            })
            .map(|code| KeyCode::new(u16::from(code - X_OFFSET)))
    }

    /// The place of a keysym at the lowest level the layout reaches: in the
    /// group in use, or for a shortcut in another group where the group in use
    /// has none, as programs match a shortcut in every group.
    fn place(&self, want: u32, shortcut: bool) -> Option<Place> {
        let mut best: Option<((bool, usize), Place)> = None;
        for (index, key) in self.keys.iter().enumerate() {
            let Some(code) = u8::try_from(index)
                .ok()
                .and_then(|i| self.first.checked_add(i))
                .filter(|&code| code > X_OFFSET)
            else {
                continue;
            };
            let groups = usize::from(key.group_info & 0x0f);
            if groups == 0 {
                continue;
            }
            let in_use = self.group % groups;
            for group in (0..groups).filter(|&group| shortcut || group == in_use) {
                for level in 0..usize::from(key.width) {
                    if key.syms.get(group * usize::from(key.width) + level) != Some(&want) {
                        continue;
                    }
                    let rank = (group != in_use, level);
                    if best.as_ref().is_some_and(|(held, _)| *held <= rank) {
                        continue;
                    }
                    let Some(mask) = self.modifiers(key, group, level) else {
                        continue;
                    };
                    let held = (0..16)
                        .map(|n| 1u16 << n)
                        .filter(|bit| mask & bit != 0)
                        .map(|bit| self.modifier_key(bit))
                        .collect::<Option<Vec<_>>>();
                    if let Some(held) = held {
                        let key = KeyCode::new(u16::from(code - X_OFFSET));
                        best = Some((rank, Place { key, held }));
                    }
                }
            }
        }
        best.map(|(_, place)| place)
    }
}

/// The pairs of a GVariant list of input sources, such as `[('xkb', 'fr')]`.
fn input_sources(listed: &str) -> Vec<(String, String)> {
    listed
        .split('(')
        .skip(1)
        .filter_map(|part| {
            let mut fields = part
                .split(')')
                .next()?
                .split(',')
                .map(|field| field.trim().trim_matches('\'').to_owned());
            Some((fields.next()?, fields.next()?))
        })
        .collect()
}

fn output(program: &str, args: &[&str]) -> Option<String> {
    let out = Command::new(program).args(args).output().ok()?;
    out.status
        .success()
        .then(|| String::from_utf8_lossy(&out.stdout).into_owned())
}

/// The group GNOME has in use: the input source used last, among the layouts in
/// the order of the list. An input method's layout is not named in the list.
fn gnome_group() -> Option<usize> {
    let read = |key| {
        output(
            "gsettings",
            &["get", "org.gnome.desktop.input-sources", key],
        )
    };
    let sources = input_sources(&read("sources")?);
    let recent = input_sources(&read("mru-sources")?);
    let active = recent
        .iter()
        .find(|source| sources.contains(source))
        .or(sources.first())?;
    let mut layouts: Vec<&str> = vec![];
    for (kind, id) in &sources {
        if kind != "xkb" {
            return None;
        }
        if !layouts.contains(&id.as_str()) {
            layouts.push(id);
        }
    }
    let index = layouts.iter().position(|id| *id == active.1)?;
    Some(index % GNOME_GROUPS)
}

/// The group KDE has in use, as its keyboard service names it.
fn kde_group() -> Option<usize> {
    let said = output(
        "busctl",
        &[
            "--user",
            "call",
            "org.kde.keyboard",
            "/Layouts",
            "org.kde.KeyboardLayouts",
            "getLayout",
        ],
    )?;
    said.strip_prefix("u ")?.trim().parse().ok()
}

/// The group in use, where the desktop names it.
fn desktop_group() -> Option<usize> {
    let desktop = env::var("XDG_CURRENT_DESKTOP").unwrap_or_default();
    if desktop.split(':').any(|name| name == "GNOME") {
        gnome_group()
    } else if desktop.split(':').any(|name| name == "KDE") {
        kde_group()
    } else {
        None
    }
}

/// The place of one character on the session's layout, the key of a shortcut
/// when Ctrl, Alt or Super is held with it.
pub fn place(c: char, shortcut: bool) -> Result<Place, String> {
    Layout::read()?
        .place(keysym(c), shortcut)
        .ok_or_else(|| format!("No key carries {c} on this keyboard layout."))
}
