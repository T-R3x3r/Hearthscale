//! The tray — the menu bar on macOS, the notification area on Windows.
//!
//! This is the only part of Hearth most users will ever see. It has to answer
//! one question at a glance — *is my machine serving?* — and offer the two
//! actions that follow from the answer.

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIcon;
use tauri::{AppHandle, Emitter, Manager, Wry};

use crate::shell::ShellStatus;

pub const ITEM_STATUS: &str = "status";
pub const ITEM_MODEL: &str = "model";
pub const ITEM_TOGGLE: &str = "toggle";
pub const ITEM_SETUP: &str = "setup";
pub const ITEM_DASHBOARD: &str = "dashboard";
pub const ITEM_QUIT: &str = "quit";

/// Build the menu for a given state.
///
/// Rebuilt on every change rather than mutated: the menu is six items, and a
/// rebuild cannot leave a stale label behind — which is the failure that
/// matters here, since a tray insisting "Online" after the engine died is
/// exactly the lie §8.1 was about.
pub fn build_menu(
    app: &AppHandle,
    status: ShellStatus,
    model: Option<&str>,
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
            ShellStatus::Unpaired => format!("Pair this {}…", crate::shell::MACHINE_NOUN),
            ShellStatus::SignedOut => format!("Pair this {} again…", crate::shell::MACHINE_NOUN),
            _ => "Open Hearthscale…".to_owned(),
        };
        menu.append(&MenuItem::with_id(app, ITEM_SETUP, label, true, None::<&str>)?)?;
    } else {
        // The window is reachable in every state, not only the broken ones —
        // "I opened the app and nothing happened" was the Windows experience
        // of a tray whose window only surfaced on trouble.
        menu.append(&MenuItem::with_id(app, ITEM_SETUP, "Open Hearthscale…", true, None::<&str>)?)?;
        let label = if status.is_running() { "Pause serving" } else { "Resume serving" };
        menu.append(&MenuItem::with_id(app, ITEM_TOGGLE, label, true, None::<&str>)?)?;
    }

    menu.append(&MenuItem::with_id(app, ITEM_DASHBOARD, "Open dashboard", true, None::<&str>)?)?;
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&MenuItem::with_id(app, ITEM_QUIT, "Quit Hearthscale", true, None::<&str>)?)?;

    Ok(menu)
}

/// Swap the tray's menu to match the current state.
pub fn refresh(
    app: &AppHandle,
    tray: &TrayIcon,
    status: ShellStatus,
    model: Option<&str>,
) -> tauri::Result<()> {
    tray.set_menu(Some(build_menu(app, status, model)?))?;
    // The tooltip is what a hover shows, and is the only place the status
    // survives once the menu closes.
    tray.set_tooltip(Some(format!("Hearthscale — {}", status.menu_label())))?;
    Ok(())
}

/// Show the onboarding window and bring it to the front.
///
/// Creating it hidden and showing on demand keeps Hearth out of the way on
/// launch: a background daemon that steals focus every login is a nuisance.
pub fn show_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("onboarding") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        // Re-derive the screen from live state. The window is long-lived and
        // usually hidden, so by the time it is opened its contents can be
        // minutes stale — and any event it missed while loading is gone for
        // good.
        let _ = app.emit("refresh", ());
    }
}
