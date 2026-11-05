//! The data a window fires a trigger with, held against the trigger: a
//! window sends only the shape of the trigger's kind, and only the values
//! its declaration names.

use std::sync::LazyLock;

use contract::app::{
    DeviceFilter, DeviceFire, HotkeyFire, HotkeyPhase, InUseDevice, InUseFire, PROGRAM,
    ProgramEvent, ProgramFire, ProgramName, SystemEvent, SystemFire, TriggerDeclaration,
};
use fancy_regex::Regex;
use serde::Serialize;
use serde::de::DeserializeOwned;
use serde_json::Value;

static PROGRAM_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(PROGRAM).expect("the program pattern compiles"));

type Checked = Result<Value, String>;

/// The data a window's fire hands the backend, or why it is refused;
/// none for a trigger the platform fires.
pub(super) fn checked(trigger: &TriggerDeclaration, data: Value) -> Option<Checked> {
    Some(match trigger {
        TriggerDeclaration::Tray { .. } => tray(data),
        TriggerDeclaration::Hotkey { hold, .. } => hotkey(*hold == Some(true), data),
        TriggerDeclaration::DeviceInUse { devices, .. } => in_use(devices, data),
        TriggerDeclaration::Program {
            programs, events, ..
        } => program(programs.as_deref(), events, data),
        TriggerDeclaration::Device { filters, .. } => device(filters, data),
        TriggerDeclaration::System { events, .. } => system(events, data),
        TriggerDeclaration::Inbound { .. }
        | TriggerDeclaration::Time { .. }
        | TriggerDeclaration::Folder { .. }
        | TriggerDeclaration::Event { .. } => return None,
    })
}

/// The data as the kind's shape reads it.
fn shaped<T: DeserializeOwned>(data: Value) -> Result<T, String> {
    serde_json::from_value(data).map_err(|e| format!("the data does not fit the trigger: {e}"))
}

fn written(fire: impl Serialize) -> Checked {
    serde_json::to_value(fire).map_err(|e| e.to_string())
}

/// Whether a word is a USB or HID id: four lowercase hex digits.
fn hex_word(word: &str) -> bool {
    word.len() == 4 && word.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

fn tray(data: Value) -> Checked {
    if data.is_null() {
        Ok(Value::Null)
    } else {
        Err("a tray item fires with no data".into())
    }
}

fn hotkey(hold: bool, data: Value) -> Checked {
    let fire: HotkeyFire = shaped(data)?;
    if fire.phase != HotkeyPhase::Pressed && !hold {
        return Err("only a hotkey declared with \"hold\" fires released or cancelled".into());
    }
    written(fire)
}

fn in_use(devices: &[InUseDevice], data: Value) -> Checked {
    let fire: InUseFire = shaped(data)?;
    if !devices.contains(&fire.device) {
        return Err(format!("the trigger hears no {}", fire.device.as_str()));
    }
    written(fire)
}

fn program(programs: Option<&[ProgramName]>, events: &[ProgramEvent], data: Value) -> Checked {
    let fire: ProgramFire = shaped(data)?;
    if !events.contains(&fire.event) {
        return Err(format!("the trigger hears no {}", fire.event.as_str()));
    }
    if !PROGRAM_RE.is_match(&fire.program).unwrap_or(false) {
        return Err("\"program\" is a program's file name".into());
    }
    let named = fire.program.to_lowercase();
    if let Some(programs) = programs
        && !programs.iter().any(|p| p.0.to_lowercase() == named)
    {
        return Err(format!("the trigger names no program {}", fire.program));
    }
    written(fire)
}

fn device(filters: &[DeviceFilter], data: Value) -> Checked {
    let fire: DeviceFire = shaped(data)?;
    if !hex_word(&fire.vendor_id) || !hex_word(&fire.product_id) {
        return Err("\"vendorId\" and \"productId\" are four lowercase hex digits".into());
    }
    if fire
        .name
        .as_ref()
        .is_some_and(|name| name.is_empty() || name.chars().count() > 200)
    {
        return Err("\"name\" is 1 to 200 characters".into());
    }
    let named = filters.iter().any(|f| {
        f.vendor_id == fire.vendor_id && f.product_id.as_ref().is_none_or(|p| *p == fire.product_id)
    });
    if !named {
        return Err(format!(
            "the trigger names no device {}:{}",
            fire.vendor_id, fire.product_id
        ));
    }
    written(fire)
}

fn system(events: &[SystemEvent], data: Value) -> Checked {
    let fire: SystemFire = shaped(data)?;
    if !events.contains(&fire.event) {
        return Err(format!("the trigger hears no {}", fire.event.as_str()));
    }
    let fits = match fire.event {
        SystemEvent::Power => fire.power.is_some() && fire.online.is_none(),
        SystemEvent::Network => fire.online.is_some() && fire.power.is_none(),
        _ => fire.power.is_none() && fire.online.is_none(),
    };
    if !fits {
        return Err(
            "\"power\" comes with a power event only, and \"online\" with a network event only"
                .into(),
        );
    }
    written(fire)
}
