//! The menu bar.
//!
//! This is the only part of Hearth most users will ever see. It has to answer
//! one question at a glance — *is my Mac serving?* — and offer the two actions
//! that follow from the answer.

use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIcon;
use tauri::{AppHandle, Emitter, Manager, Wry};

use crate::shell::ShellStatus;

pub const ITEM_STATUS: &str = "status";
pub const ITEM_MODEL: &str = "model";
pub const ITEM_TOGGLE: &str = "toggle";
pub const ITEM_KEEP_AWAKE: &str = "keep-awake";
pub const ITEM_LAUNCH_AT_LOGIN: &str = "launch-at-login";
pub const ITEM_SETUP: &str = "setup";
pub const ITEM_DASHBOARD: &str = "dashboard";
pub const ITEM_QUIT: &str = "quit";

#[derive(Debug, Clone, Copy)]
pub struct AvailabilitySettings {
    pub show_controls: bool,
    pub keep_awake: bool,
    /// The preference is on and the daemon is running, but IOKit is not
    /// actually holding the assertion. Say so: a checked item over a failed
    /// assertion is the same class of lie as a tray reading "Online" after the
    /// engine died (§8.1).
    pub keep_awake_failed: bool,
    pub launch_at_login: bool,
}

impl AvailabilitySettings {
    fn keep_awake_label(&self) -> &'static str {
        if self.keep_awake_failed {
            "Keep this Mac available — not working"
        } else {
            "Keep this Mac available"
        }
    }
}

/// Build the menu for a given state.
///
/// Rebuilt on every change rather than mutated: the menu is tiny, and a
/// rebuild cannot leave a stale label behind — which is the failure that
/// matters here, since a tray insisting "Online" after the engine died is
/// exactly the lie §8.1 was about.
pub fn build_menu(
    app: &AppHandle,
    status: ShellStatus,
    model: Option<&str>,
    availability: AvailabilitySettings,
) -> tauri::Result<Menu<Wry>> {
    // Status and model are labels, not actions — disabled so they cannot be
    // clicked to no effect.
    let status_item =
        MenuItem::with_id(app, ITEM_STATUS, status.menu_label(), false, None::<&str>)?;

    let menu = Menu::new(app)?;
    menu.append(&status_item)?;

    if let Some(model) = model {
        let model_item = MenuItem::with_id(app, ITEM_MODEL, model, false, None::<&str>)?;
        menu.append(&model_item)?;
    }

    menu.append(&PredefinedMenuItem::separator(app)?)?;

    if status.needs_attention() {
        // Nothing to pause or resume; the user has to go through the window.
        // "Pair" is the word the web app and the docs use; "sign in" would be
        // a third name for the same thing.
        let label = match status {
            ShellStatus::Unpaired => "Pair this Mac…",
            ShellStatus::SignedOut => "Pair this Mac again…",
            _ => "Open Hearth…",
        };
        menu.append(&MenuItem::with_id(app, ITEM_SETUP, label, true, None::<&str>)?)?;
    } else {
        let label = if status.is_running() { "Pause serving" } else { "Resume serving" };
        menu.append(&MenuItem::with_id(app, ITEM_TOGGLE, label, true, None::<&str>)?)?;
    }

    if availability.show_controls {
        menu.append(&PredefinedMenuItem::separator(app)?)?;
        menu.append(&CheckMenuItem::with_id(
            app,
            ITEM_KEEP_AWAKE,
            availability.keep_awake_label(),
            true,
            availability.keep_awake,
            None::<&str>,
        )?)?;
        menu.append(&CheckMenuItem::with_id(
            app,
            ITEM_LAUNCH_AT_LOGIN,
            "Open Hearth at login",
            true,
            availability.launch_at_login,
            None::<&str>,
        )?)?;
    }

    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&MenuItem::with_id(app, ITEM_DASHBOARD, "Open dashboard", true, None::<&str>)?)?;
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&MenuItem::with_id(app, ITEM_QUIT, "Quit Hearth", true, None::<&str>)?)?;

    Ok(menu)
}

/// Swap the tray's menu to match the current state.
pub fn refresh(
    app: &AppHandle,
    tray: &TrayIcon,
    status: ShellStatus,
    model: Option<&str>,
    availability: AvailabilitySettings,
) -> tauri::Result<()> {
    tray.set_menu(Some(build_menu(app, status, model, availability)?))?;
    // The tooltip is what a hover shows, and is the only place the status
    // survives once the menu closes.
    tray.set_tooltip(Some(format!("Hearth — {}", status.menu_label())))?;
    Ok(())
}

/// Show the onboarding window and bring it to the front.
///
/// Creating it hidden and showing on demand keeps Hearth out of the way on
/// launch: a background daemon that steals focus every login is a nuisance.
pub fn show_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("onboarding") {
        let _ = window.show();
        let _ = window.set_focus();
        // Re-derive the screen from live state. The window is long-lived and
        // usually hidden, so by the time it is opened its contents can be
        // minutes stale — and any event it missed while loading is gone for
        // good.
        let _ = app.emit("refresh", ());
    }
}
