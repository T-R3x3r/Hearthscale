//! Reading an app's manifest: the file as `JSON.parse` reads it, the api
//! check, the lowest Hearthscale version of an installed package, the
//! generated schema of `contract::app::Manifest`, and the checks the
//! schema cannot express. A refusal names every problem it finds, so a
//! developer fixes them in one pass, in the words the manifest parser of
//! `packages/contract` uses.

use std::collections::HashSet;
use std::fs;
use std::io::ErrorKind;
use std::path::Path;
use std::sync::LazyLock;

use contract::app::{
    AgentDefinition, BluetoothFilter, DeviceFilter, HidFilter, Lifetime, MANIFEST_API, Manifest,
    McpServerDeclaration, PERSON_KEYS, Placement, SerialFilter, SettingDeclaration, SettingsItem,
    StringSetting, SurfaceDeclaration, SystemEvent, ToolVisibility, TriggerDeclaration, UsbFilter,
    Uses, ViewPermission,
};
use fancy_regex::Regex;
use serde_json::{Map, Value};
use url::Url;

use contract::accounts::{AccountFieldKind, AccountKind, PROVIDERS};
use contract::catalogue::ManifestKind;

use crate::issues::schema_issues;
use crate::triggers::hotkey_words;
use toolkit::js::{as_parsed, number_words};
use toolkit::schemas::{schema_error, schema_problem};

/// The core tools an agent names in `tools` to get them.
pub const CORE_TOOL_NAMES: [&str; 20] = [
    "read",
    "write",
    "edit",
    "find",
    "grep",
    "file_search",
    "bash",
    "generate",
    "spawn_agent",
    "message_agent",
    "wait_agents",
    "stop_agent",
    "ask",
    "tool_search",
    "tool_call",
    "exec",
    "exec_wait",
    "bash_wait",
    "python",
    "workspace_open",
];

/// The core tools an agent gets another way, never by naming them, with
/// that way.
const GIVEN_CORE_TOOLS: [(&str, &str); 2] = [
    ("finish", "declaring \"result\""),
    ("memory", "naming \"memory\" in \"roots\""),
];

/// A failed read of a package's file or folder, in words.
pub fn read_error(e: &std::io::Error, path: &Path) -> String {
    let path = path.display();
    match e.kind() {
        ErrorKind::NotFound => format!("{path} does not exist"),
        ErrorKind::PermissionDenied => format!("{path} may not be read"),
        _ => format!("{path} cannot be read: {e}"),
    }
}

/// The words of an `app.json` that does not parse as JSON.
fn parse_words(e: &serde_json::Error) -> String {
    if e.is_eof() {
        return "app.json ends before its JSON is complete".into();
    }
    format!("app.json is not valid JSON: {e}")
}

/// The version of this Hearthscale, which a manifest's `hearthscale`
/// names the lowest of.
pub const HEARTHSCALE: &str = env!("CARGO_PKG_VERSION");

/// The three numbers of a version. A pre-release counts as its version:
/// `0.4.0-rc.1` is built from the code `0.4.0` ships.
fn version_numbers(version: &str) -> Option<[u64; 3]> {
    let release = version
        .split_once('-')
        .map_or(version, |(numbers, _)| numbers);
    let mut parts = release.split('.').map(|part| part.parse::<u64>().ok());
    let numbers = [parts.next()??, parts.next()??, parts.next()??];
    parts.next().is_none().then_some(numbers)
}

/// The refusal of a package whose lowest Hearthscale version is newer than
/// this one, naming both versions; none for a package this Hearthscale
/// runs, or a version that does not read, which the schema refuses.
pub fn newer_needed(lowest: &str) -> Option<String> {
    let (Some(needed), Some(this)) = (version_numbers(lowest), version_numbers(HEARTHSCALE)) else {
        return None;
    };
    (needed > this).then(|| {
        format!("needs Hearthscale {lowest} or later, and this is Hearthscale {HEARTHSCALE}")
    })
}

/// The parsed manifest of an installed folder: an api other than this
/// platform's is refused with the direction of the mismatch, and a
/// package that needs a newer Hearthscale with both versions.
pub fn read_manifest(dir: &Path) -> Result<Manifest, String> {
    let raw = read_raw(dir)?;
    if let Some(Value::String(lowest)) = raw.get("hearthscale")
        && let Some(refusal) = newer_needed(lowest)
    {
        return Err(format!("this app {refusal}; update Hearthscale"));
    }
    parse_manifest(raw)
}

/// The parsed manifest of a dev-linked folder, read as an installed one
/// but whatever Hearthscale version it names: the folder is the
/// developer's own, linked to the build they run.
pub fn read_linked_manifest(dir: &Path) -> Result<Manifest, String> {
    parse_manifest(read_raw(dir)?)
}

/// A folder's `app.json` as `JSON.parse` reads it, once its api is this
/// platform's.
fn read_raw(dir: &Path) -> Result<Value, String> {
    let file = dir.join("app.json");
    if file.is_dir() {
        return Err("app.json is a folder, not a file".into());
    }
    let bytes = fs::read(&file).map_err(|e| read_error(&e, &file))?;
    let text = String::from_utf8_lossy(&bytes);
    let text = text.strip_prefix('\u{feff}').unwrap_or(&text);
    let raw: Value = serde_json::from_str(text).map_err(|e| parse_words(&e))?;
    let raw = as_parsed(raw);
    if let Some(Value::Number(api)) = raw.get("api") {
        let value = api.as_f64().unwrap_or(f64::NAN);
        if value != f64::from(MANIFEST_API) {
            let api = number_words(api);
            return Err(if value > f64::from(MANIFEST_API) {
                format!("this app needs a newer Hearthscale (api {api}); update Hearthscale")
            } else {
                format!("this app was built for an older Hearthscale (api {api}); update the app")
            });
        }
    }
    Ok(raw)
}

/// A manifest's text as `JSON.parse` reads it, parsed and validated;
/// refused with every problem it holds.
pub fn parse_manifest_text(text: &str) -> Result<Manifest, String> {
    let raw: Value = serde_json::from_str(text).map_err(|e| parse_words(&e))?;
    parse_manifest(raw)
}

/// Parses and validates a manifest object as `JSON.parse` read it;
/// refuses it with every problem it finds.
pub fn parse_manifest(value: Value) -> Result<Manifest, String> {
    let value = as_parsed(value);
    let issues = schema_issues(&value);
    if !issues.is_empty() {
        return Err(format!("app.json: {}", issues.join("; ")));
    }
    let manifest: Manifest = serde_json::from_value(value).map_err(|e| format!("app.json: {e}"))?;
    let problems = cross_checks(&manifest);
    if !problems.is_empty() {
        return Err(format!("app.json: {}", problems.join("; ")));
    }
    Ok(manifest)
}

/// Whether an address is `https:`, or `http:` on this machine.
pub fn reachable_url(value: &str) -> bool {
    match Url::parse(value) {
        Ok(url) if url.scheme() == "https" => true,
        Ok(url) => {
            url.scheme() == "http" && url.host_str().is_some_and(fence::hosts::is_loopback_name)
        }
        Err(_) => false,
    }
}

/// Whether a name is a relative path inside the package, forward slashes,
/// never leaving it.
pub fn inside_package(p: &str) -> bool {
    let mut chars = p.chars();
    let drive =
        matches!((chars.next(), chars.next()), (Some(c), Some(':')) if c.is_ascii_alphabetic());
    !p.starts_with('/') && !drive && !p.split('/').any(|part| part == "..")
}

/// Whether a name is a `ui://` resource of one of the app's MCP servers.
pub fn is_ui_resource(entry: &str) -> bool {
    entry
        .strip_prefix("ui://")
        .is_some_and(|rest| !rest.is_empty() && !rest.chars().any(char::is_whitespace))
}

fn is_core_name(name: &str) -> bool {
    CORE_TOOL_NAMES.contains(&name) || GIVEN_CORE_TOOLS.iter().any(|(given, _)| *given == name)
}

/// The agent blocks of a manifest with where each is declared.
pub fn agent_blocks(m: &Manifest) -> Vec<(String, &AgentDefinition)> {
    let mut agents = Vec::new();
    if let Some(agent) = &m.agent {
        agents.push(("agent".to_string(), agent));
    }
    for (name, block) in m.agents.iter().flatten() {
        agents.push((format!("agents.{name}"), block));
    }
    agents
}

fn is_object_schema(schema: &Map<String, Value>) -> bool {
    schema.get("type").and_then(Value::as_str) == Some("object")
}

/// The checks the schema cannot express: names that refer to other names
/// in the same manifest, and collisions with the core's names.
fn cross_checks(m: &Manifest) -> Vec<String> {
    let mut problems = Vec::new();
    let tools = m.tools.as_deref().unwrap_or_default();
    let mut own: HashSet<&str> = HashSet::new();
    for tool in tools {
        if is_core_name(&tool.name) {
            problems.push(format!("tool \"{}\" takes a core tool's name", tool.name));
        }
        if !own.insert(&tool.name) {
            problems.push(format!("tool \"{}\" is declared twice", tool.name));
        }
    }
    for tool in tools {
        if let Some(view) = &tool.view {
            let surface = m.surfaces.iter().flatten().find_map(|s| match s {
                SurfaceDeclaration::View(v) if v.id == *view => Some(v),
                _ => None,
            });
            match surface {
                None => problems.push(format!(
                    "tool \"{}\" names the view \"{view}\", which is not declared",
                    tool.name
                )),
                Some(surface) if !surface.placements.contains(&Placement::Inline) => {
                    problems.push(format!(
                        "tool \"{}\" names the surface \"{view}\", which is not placed inline",
                        tool.name
                    ));
                }
                Some(_) => {}
            }
        }
        if let Some(input) = schema_error(&tool.input) {
            problems.push(format!(
                "tool \"{}\" declares an \"input\" that does not compile: {input}",
                tool.name
            ));
        }
        if let Some(output) = &tool.output {
            if !is_object_schema(output) {
                problems.push(format!(
                    "tool \"{}\" declares an \"output\" that is not an object schema",
                    tool.name
                ));
            }
            if let Some(error) = schema_error(output) {
                problems.push(format!(
                    "tool \"{}\" declares an \"output\" that does not compile: {error}",
                    tool.name
                ));
            }
        }
    }
    let view_only: HashSet<&str> = tools
        .iter()
        .filter(|t| {
            t.visibility.as_ref().is_some_and(|v| {
                !v.contains(&ToolVisibility::Model) && !v.contains(&ToolVisibility::Person)
            })
        })
        .map(|t| t.name.as_str())
        .collect();
    let offered = m
        .capabilities
        .as_ref()
        .and_then(|c| c.tools.as_deref())
        .unwrap_or_default();
    // An app with MCP servers may offer any name, since those servers
    // list their tools only when they run.
    for name in offered {
        if !own.contains(name.as_str()) && m.mcp.is_none() {
            problems.push(format!(
                "\"capabilities.tools\" offers \"{name}\", which is not declared"
            ));
        }
        if view_only.contains(name.as_str()) {
            problems.push(format!(
                "\"capabilities.tools\" offers \"{name}\", which only the app's views may call"
            ));
        }
        if is_core_name(&format!("{}_{name}", m.id)) {
            problems.push(format!(
                "\"capabilities.tools\" offers \"{name}\", whose name {}_{name} is a core tool's",
                m.id
            ));
        }
    }
    let events = m
        .capabilities
        .as_ref()
        .and_then(|c| c.events.as_deref())
        .unwrap_or_default();
    let names: Vec<&str> = events.iter().map(|e| e.name.as_str()).collect();
    problems.extend(twice(&names, "\"capabilities.events\""));
    for event in events {
        let named = event.name.as_str();
        if own.contains(named) || offered.iter().any(|tool| tool == named) {
            problems.push(format!(
                "event \"{named}\" takes the name of one of the app's tools"
            ));
        }
        if let Some(error) = schema_error(&event.data) {
            problems.push(format!(
                "event \"{}\" declares a \"data\" that does not compile: {error}",
                event.name
            ));
        }
    }
    if !events.is_empty() && m.environment.is_none() {
        problems.push(
            "\"capabilities.events\" needs an \"environment\" for the backend that publishes them"
                .into(),
        );
    }
    if !tools.is_empty() && m.environment.is_none() {
        problems
            .push("\"tools\" needs an \"environment\" for the backend that implements them".into());
    }
    for (place, block) in agent_blocks(m) {
        for name in block.tools.iter().flatten() {
            if let Some((_, way)) = GIVEN_CORE_TOOLS.iter().find(|(given, _)| given == name) {
                problems.push(format!(
                    "\"{place}.tools\" names \"{name}\", which an agent gets by {way}"
                ));
            } else if !CORE_TOOL_NAMES.contains(&name.as_str()) && !own.contains(name.as_str()) {
                problems.push(format!(
                    "\"{place}.tools\" names \"{name}\", which is neither a core tool nor declared"
                ));
            } else if view_only.contains(name.as_str()) {
                problems.push(format!(
                    "\"{place}.tools\" names \"{name}\", which only the app's views may call"
                ));
            }
        }
        if let Some(result) = &block.result {
            if !is_object_schema(result) {
                problems.push(format!("\"{place}.result\" is not an object schema"));
            }
            if let Some(error) = schema_error(result) {
                problems.push(format!("\"{place}.result\" does not compile: {error}"));
            }
        }
        if block.projects == Some(true) && place != "agent" {
            problems.push(format!(
                "\"{place}.projects\": only the default agent files sessions into projects"
            ));
        }
    }
    if m.agents.is_some() && m.agent.is_none() {
        problems.push("\"agents\" needs a default \"agent\" beside it".into());
    }
    problems.extend(surface_checks(m, &own));
    problems.extend(settings_checks(m, &own));
    if let Some(mentions) = &m.mentions {
        problems.extend(tool_named(m, &own, "\"mentions.tool\"", &mentions.tool));
    }
    problems.extend(network_checks(m));
    problems.extend(mcp_checks(m));
    problems.extend(account_checks(m));
    problems.extend(permission_checks(m));
    problems.extend(trigger_checks(m));
    problems
}

/// The problems of the permissions: one named twice, a filter that names
/// no field, a product without its vendor, a usage without its usage page,
/// and a filter one family names twice.
fn permission_checks(m: &Manifest) -> Vec<String> {
    let permissions = m.permissions.as_deref().unwrap_or_default();
    let words: Vec<&str> = permissions.iter().map(ViewPermission::word).collect();
    let mut problems = twice(&words, "\"permissions\"");
    for permission in permissions {
        let place = format!("\"{}\"", permission.word());
        let mut named = |empty: bool, product: bool, usage: bool| {
            if empty {
                problems.push(format!("{place} names a filter with no field"));
            }
            if product {
                problems.push(format!("{place} names a productId without its vendorId"));
            }
            if usage {
                problems.push(format!("{place} names a usage without its usagePage"));
            }
        };
        let facts: Vec<String> = match permission {
            ViewPermission::Hid(filters) => {
                for f in filters {
                    named(
                        f.fact().is_empty(),
                        f.product_id.is_some() && f.vendor_id.is_none(),
                        f.usage.is_some() && f.usage_page.is_none(),
                    );
                }
                filters.iter().map(HidFilter::fact).collect()
            }
            ViewPermission::Usb(filters) => {
                for f in filters {
                    named(
                        f.fact().is_empty(),
                        f.product_id.is_some() && f.vendor_id.is_none(),
                        false,
                    );
                }
                filters.iter().map(UsbFilter::fact).collect()
            }
            ViewPermission::Serial(filters) => filters.iter().map(SerialFilter::fact).collect(),
            ViewPermission::Bluetooth(filters) => {
                for f in filters {
                    named(f.fact().is_empty(), false, false);
                }
                filters.iter().map(BluetoothFilter::fact).collect()
            }
            _ => Vec::new(),
        };
        let facts: Vec<&str> = facts.iter().map(String::as_str).collect();
        problems.extend(twice(&facts, &place));
    }
    problems
}

/// The keys no hotkey may take, by the modifiers held with them: the
/// combinations programs use to edit text and the system uses to switch
/// and close windows. `primary` stands for Control, Command and Super,
/// each of which a system reads as its editing modifier.
const TAKEN_KEYS: [(&str, &str); 5] = [
    (
        "primary",
        "a c f n o p q r s t v w x y z tab enter backspace delete insert escape left right up down home end",
    ),
    ("primary+shift", "z tab escape"),
    ("alt", "tab f4 space escape left right"),
    ("alt+shift", "tab"),
    ("alt+primary", "delete"),
];

pub(crate) static PERSON_KEYS_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(PERSON_KEYS).expect("the pattern of a person's keys compiles"));

/// The problems of the triggers: a name declared twice, a hotkey that
/// takes keys other programs need, a value one trigger's list names
/// twice, and a system trigger whose `idleSeconds` and its `idle` and
/// `active` events do not come together.
fn trigger_checks(m: &Manifest) -> Vec<String> {
    let triggers = m.triggers.as_deref().unwrap_or_default();
    let names: Vec<&str> = triggers.iter().map(TriggerDeclaration::name).collect();
    let mut problems = twice(&names, "\"triggers\"");
    for trigger in triggers {
        let place = format!("trigger \"{}\"", trigger.name());
        match trigger {
            TriggerDeclaration::Hotkey {
                keys: Some(keys),
                armed,
                ..
            } => {
                if keys == "Escape" || PERSON_KEYS_RE.is_match(keys).unwrap_or(false) {
                    if *armed != Some(false) {
                        problems.push(format!(
                            "{place} names {keys} alone, which only a hotkey with \"armed\": false holds"
                        ));
                    }
                } else if let Some(why) = hotkey_problem(keys) {
                    problems.push(format!("{place} names {keys}, {why}"));
                }
            }
            TriggerDeclaration::DeviceInUse { devices, .. } => {
                let devices: Vec<&str> = devices.iter().map(|d| d.as_str()).collect();
                problems.extend(twice(&devices, &place));
            }
            TriggerDeclaration::Program {
                programs, events, ..
            } => {
                let events: Vec<&str> = events.iter().map(|e| e.as_str()).collect();
                problems.extend(twice(&events, &place));
                let programs: Vec<String> = programs
                    .iter()
                    .flatten()
                    .map(|p| p.0.to_lowercase())
                    .collect();
                let programs: Vec<&str> = programs.iter().map(String::as_str).collect();
                problems.extend(twice(&programs, &place));
            }
            TriggerDeclaration::Device { filters, .. } => {
                let filters: Vec<String> = filters.iter().map(DeviceFilter::words).collect();
                let filters: Vec<&str> = filters.iter().map(String::as_str).collect();
                problems.extend(twice(&filters, &place));
            }
            TriggerDeclaration::System {
                events,
                idle_seconds,
                ..
            } => {
                let words: Vec<&str> = events.iter().map(|e| e.as_str()).collect();
                problems.extend(twice(&words, &place));
                let idle = events
                    .iter()
                    .any(|e| matches!(e, SystemEvent::Idle | SystemEvent::Active));
                match (idle, idle_seconds) {
                    (true, None) => problems.push(format!(
                        "{place} hears idle or active and names no \"idleSeconds\""
                    )),
                    (false, Some(_)) => problems.push(format!(
                        "{place} names \"idleSeconds\" and hears neither idle nor active"
                    )),
                    _ => {}
                }
            }
            _ => {}
        }
    }
    problems
}

/// Why a hotkey may not take its keys, if it may not.
pub(crate) fn hotkey_problem(keys: &str) -> Option<&'static str> {
    let mut words = hotkey_words(keys);
    let key = words.pop()?;
    let mut held: Vec<&str> = words
        .iter()
        .map(|word| match word.as_str() {
            "shift" | "altgr" | "alt" => word.as_str(),
            _ => "primary",
        })
        .collect();
    held.sort_unstable();
    held.dedup();
    if held.iter().all(|m| matches!(*m, "shift" | "altgr")) {
        return Some("which types text in every program");
    }
    let held = held.join("+");
    TAKEN_KEYS
        .iter()
        .any(|(modifiers, taken)| *modifiers == held && taken.split(' ').any(|k| k == key))
        .then_some("which other programs or the system use")
}

/// A problem when `name` is not a tool the host may call for the app's own
/// screens: one it declares in `tools` that its views may call, or, for an
/// app with MCP servers, any name, since those servers list their tools
/// only when they run.
fn tool_named(m: &Manifest, own: &HashSet<&str>, place: &str, name: &str) -> Vec<String> {
    let tool = m.tools.iter().flatten().find(|t| t.name == name);
    if tool
        .and_then(|t| t.visibility.as_ref())
        .is_some_and(|v| !v.contains(&ToolVisibility::App) && !v.contains(&ToolVisibility::Person))
    {
        return vec![format!(
            "{place} names \"{name}\", which only agents may call"
        )];
    }
    if own.contains(name) || m.mcp.is_some() {
        return Vec::new();
    }
    vec![format!("{place} names \"{name}\", which is not declared")]
}

/// A problem when `name` is not a tool a setting's picker may list its values
/// from: it runs with no press, so it is one the app declares, its screens may
/// call, and that neither changes anything nor reaches out.
fn list_tool_problem(m: &Manifest, who: &str, name: &str) -> Option<String> {
    let place = format!("{who} names \"{name}\"");
    let Some(tool) = m.tools.iter().flatten().find(|t| t.name == name) else {
        return Some(format!("{place}, which is not declared"));
    };
    if tool.mutating || tool.outbound {
        return Some(format!(
            "{place}, which changes something or reaches out: a list runs with no press"
        ));
    }
    tool.visibility
        .as_ref()
        .is_some_and(|v| !v.contains(&ToolVisibility::App))
        .then(|| format!("{place}, which the app's screens may not call"))
}

/// A problem for each value a list holds more than once.
fn twice(list: &[&str], place: &str) -> Vec<String> {
    let mut seen = HashSet::new();
    list.iter()
        .filter(|value| !seen.insert(**value))
        .map(|value| format!("{place} names \"{value}\" twice"))
        .collect()
}

fn surface_checks(m: &Manifest, own: &HashSet<&str>) -> Vec<String> {
    let mut problems = Vec::new();
    let mut ids = HashSet::new();
    let mut opened: Vec<(String, String)> = Vec::new();
    let mut rail = Vec::new();
    for surface in m.surfaces.iter().flatten() {
        let place = format!("surface \"{}\"", surface.id());
        if !ids.insert(surface.id()) {
            problems.push(format!("{place} is declared twice"));
        }
        let placements: Vec<&str> = surface
            .placements()
            .iter()
            .map(|p| match p {
                Placement::Rail => "rail",
                Placement::Tab => "tab",
                Placement::Inline => "inline",
                Placement::Modal => "modal",
                Placement::Overlay => "overlay",
                Placement::Popover => "popover",
            })
            .collect();
        problems.extend(twice(&placements, &format!("{place} \"placements\"")));
        if placements.contains(&"rail") {
            rail.push(surface.id());
        }
        let view = matches!(surface, SurfaceDeclaration::View(_));
        if placements.contains(&"inline") && !view {
            problems.push(format!("{place} is placed inline, which only a view is"));
        } else if placements.contains(&"inline")
            && !m
                .tools
                .iter()
                .flatten()
                .any(|t| t.view.as_deref() == Some(surface.id()))
        {
            problems.push(format!(
                "{place} is placed inline, and no tool names it as its \"view\""
            ));
        }
        if placements.contains(&"modal") && !view {
            problems.push(format!(
                "{place} is placed in a modal, which only a view is"
            ));
        }
        if placements.contains(&"overlay") && !view {
            problems.push(format!(
                "{place} is placed in an overlay, which only a view is"
            ));
        } else if placements.contains(&"overlay")
            && !m.uses.iter().flatten().any(|u| *u == Uses::DesktopOverlay)
        {
            problems.push(format!(
                "{place} is placed in an overlay, and \"uses\" names no \"desktop.overlay\""
            ));
        }
        if placements.contains(&"popover") && !view {
            problems.push(format!(
                "{place} is placed in a popover, which only a view is"
            ));
        }
        let actions = surface.quick_actions();
        if !actions.is_empty() && !placements.contains(&"rail") {
            problems.push(format!(
                "{place} has quick actions and no \"rail\" placement to offer them in"
            ));
        }
        for action in actions {
            problems.extend(tool_named(
                m,
                own,
                &format!("{place} quick action \"{}\"", action.title),
                &action.tool,
            ));
        }
        match surface {
            SurfaceDeclaration::View(view) => {
                if is_ui_resource(&view.entry) && m.mcp.is_none() {
                    problems.push(format!(
                        "{place} names {}, and the app declares no \"mcp\" server",
                        view.entry
                    ));
                }
                if let Some(tool) = &view.tool {
                    problems.extend(tool_named(m, own, &format!("{place} \"tool\""), tool));
                }
                if view.opens.is_some() && !placements.contains(&"tab") {
                    problems.push(format!(
                        "{place} opens files and has no \"tab\" placement to show them in"
                    ));
                }
                if view.shows.is_some()
                    && !placements.contains(&"tab")
                    && !placements.contains(&"rail")
                {
                    problems.push(format!(
                        "{place} shows files or changes and has no \"rail\" or \"tab\" placement to show them in"
                    ));
                }
                for extension in view.opens.iter().flatten() {
                    if let Some((_, other)) = opened.iter().find(|(e, _)| *e == extension.0) {
                        problems.push(format!(
                            "{place} opens {}, which surface \"{other}\" opens",
                            extension.0
                        ));
                    }
                    opened.retain(|(e, _)| *e != extension.0);
                    opened.push((extension.0.clone(), view.id.clone()));
                }
            }
            SurfaceDeclaration::Web(web) => {
                if let Ok(url) = Url::parse(&web.entry) {
                    let https = url.scheme() == "https";
                    let port =
                        url.port()
                            .filter(|&p| p != 0)
                            .unwrap_or(if https { 443 } else { 80 });
                    let host = url.host_str().unwrap_or_default();
                    let network: Vec<String> = m
                        .environment
                        .as_ref()
                        .and_then(|e| e.network.as_deref())
                        .unwrap_or_default()
                        .iter()
                        .map(|n| n.0.clone())
                        .collect();
                    if !fence::hosts::allows(&network, host, port) {
                        let shown = match url.port() {
                            Some(p) => format!("{host}:{p}"),
                            None => host.to_string(),
                        };
                        problems.push(format!(
                            "{place} opens on {shown}, which \"environment.network\" does not name"
                        ));
                    }
                }
            }
        }
    }
    if rail.len() > 1 {
        let named: Vec<String> = rail.iter().map(|id| format!("\"{id}\"")).collect();
        problems.push(format!(
            "surfaces {} all take the rail; one may",
            named.join(", ")
        ));
    }
    problems
}

fn settings_checks(m: &Manifest, own: &HashSet<&str>) -> Vec<String> {
    let mut problems = Vec::new();
    for (kind, need) in m.models.iter().flatten() {
        if let Some(tool) = &need.recommend {
            let who = format!("the {} model", kind.as_str());
            problems.extend(list_tool_problem(m, &who, tool));
        }
        let Some(input) = &need.input else { continue };
        let named = m
            .settings
            .as_ref()
            .is_some_and(|settings| settings.schema.properties.contains_key(input));
        if !named {
            problems.push(format!(
                "the {} model names the input \"{input}\", which is not a setting",
                kind.as_str()
            ));
        }
    }
    let Some(settings) = &m.settings else {
        return problems;
    };
    let schema = match serde_json::to_value(&settings.schema) {
        Ok(Value::Object(schema)) => schema,
        _ => Map::new(),
    };
    let names: Vec<&String> = settings.schema.properties.keys().collect();
    match schema_error(&schema) {
        Some(compiled) => {
            problems.push(format!("\"settings.schema\" does not compile: {compiled}"))
        }
        None => {
            let defaults: Map<String, Value> = settings
                .schema
                .properties
                .iter()
                .map(|(name, setting)| {
                    let value = serde_json::to_value(setting)
                        .ok()
                        .and_then(|v| v.get("default").cloned())
                        .unwrap_or(Value::Null);
                    (name.clone(), value)
                })
                .collect();
            if let Some(wrong) = schema_problem(&schema, &Value::Object(defaults), "the defaults") {
                problems.push(format!("\"settings.schema\": {wrong}"));
            }
        }
    }
    for (name, setting) in &settings.schema.properties {
        let SettingDeclaration::String(StringSetting {
            options_from: Some(tool),
            choices,
            ..
        }) = setting
        else {
            continue;
        };
        if choices.is_some() {
            problems.push(format!(
                "setting \"{name}\" names both \"enum\" and \"optionsFrom\""
            ));
        }
        problems.extend(list_tool_problem(m, &format!("setting \"{name}\""), tool));
    }
    let Some(layout) = &settings.layout else {
        return problems;
    };
    let mut placed: Vec<(&str, usize)> = Vec::new();
    for group in layout {
        for item in &group.items {
            match item {
                SettingsItem::Tool { tool, .. } => problems.extend(tool_named(
                    m,
                    own,
                    &format!("settings group \"{}\"", group.title),
                    tool,
                )),
                SettingsItem::Property {
                    property,
                    when,
                    actions,
                } => {
                    if let Some(actions) = actions {
                        for action in actions {
                            problems.extend(tool_named(
                                m,
                                own,
                                &format!("settings group \"{}\"", group.title),
                                &action.tool,
                            ));
                        }
                        if matches!(
                            settings.schema.properties.get(property),
                            Some(
                                SettingDeclaration::Array(_)
                                    | SettingDeclaration::String(StringSetting {
                                        multiline: Some(true),
                                        ..
                                    })
                            )
                        ) {
                            problems.push(format!(
                                "the setting \"{property}\" fills its row and takes no \"actions\""
                            ));
                        }
                    }
                    if let Some(when) = when.as_ref().filter(|w| !names.contains(&&w.property)) {
                        problems.push(format!(
                            "settings group \"{}\" shows \"{property}\" by \"{}\", which is not a setting",
                            group.title, when.property
                        ));
                    }
                    if !names.contains(&property) {
                        problems.push(format!(
                            "settings group \"{}\" names \"{property}\", which is not a setting",
                            group.title
                        ));
                    } else if let Some(count) = placed.iter_mut().find(|(n, _)| n == property) {
                        count.1 += 1;
                    } else {
                        placed.push((property, 1));
                    }
                }
            }
        }
    }
    for name in names {
        let count = placed
            .iter()
            .find(|(n, _)| *n == name.as_str())
            .map_or(0, |(_, c)| *c);
        if count == 0 {
            problems.push(format!(
                "the setting \"{name}\" sits in no group of \"settings.layout\""
            ));
        }
        if count > 1 {
            problems.push(format!(
                "the setting \"{name}\" sits in more than one group of \"settings.layout\""
            ));
        }
    }
    problems
}

fn network_checks(m: &Manifest) -> Vec<String> {
    let network: Vec<&str> = m
        .environment
        .as_ref()
        .and_then(|e| e.network.as_deref())
        .unwrap_or_default()
        .iter()
        .map(|n| n.0.as_str())
        .collect();
    let mut problems = twice(&network, "\"environment.network\"");
    if network.contains(&"*") && network.len() > 1 {
        problems.push(
            "\"environment.network\" names \"*\", which covers every host, beside other hosts"
                .into(),
        );
    }
    let Some(environment) = &m.environment else {
        return problems;
    };
    let listen: Vec<String> = environment
        .listen
        .iter()
        .flatten()
        .map(|port| port.0.to_string())
        .collect();
    let ports: Vec<&str> = listen.iter().map(String::as_str).collect();
    problems.extend(twice(&ports, "\"environment.listen\""));
    for port in environment.listen.iter().flatten() {
        if let Some((_, program)) = models::PROVIDER_PORTS.iter().find(|(p, _)| *p == port.0) {
            problems.push(format!(
                "\"environment.listen\" names port {}, where {program} serves",
                port.0
            ));
        }
    }
    if !listen.is_empty() && environment.lifetime != Some(Lifetime::Service) {
        problems.push("\"environment.listen\" needs \"lifetime\": \"service\"".into());
    }
    problems
}

fn is_env_name(name: &str) -> bool {
    let mut chars = name.chars();
    chars.next().is_some_and(|c| c.is_ascii_uppercase())
        && chars.all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_')
}

/// The checks of `mcp` entries, made here so that a refusal names the
/// entry's own fault rather than the shapes it fits neither of.
fn mcp_checks(m: &Manifest) -> Vec<String> {
    let mut problems = Vec::new();
    let servers = m.mcp.as_deref().unwrap_or_default();
    for server in servers {
        match server {
            McpServerDeclaration::Remote(remote) => {
                if !reachable_url(&remote.url) {
                    problems.push(format!(
                        "\"mcp\" names {}, which is not an https: address, nor an http: address on this device",
                        remote.url
                    ));
                }
                if let Some(oauth) = &remote.oauth {
                    if oauth.client_id.trim().is_empty() {
                        problems.push(format!(
                            "\"mcp\" entry {} names an empty \"oauth.clientId\"",
                            remote.url
                        ));
                    }
                    let endpoints = &oauth.endpoints;
                    if endpoints.authorization.is_none() && endpoints.device.is_none() {
                        problems.push(format!(
                            "\"mcp\" entry {} names neither \"oauth.endpoints.authorization\" nor \"oauth.endpoints.device\"",
                            remote.url
                        ));
                    }
                    for endpoint in [
                        endpoints.authorization.as_ref(),
                        Some(&endpoints.token),
                        endpoints.device.as_ref(),
                    ]
                    .into_iter()
                    .flatten()
                    {
                        if !reachable_url(endpoint) {
                            problems.push(format!(
                                "\"mcp\" entry {} names the endpoint {endpoint}, which is not an https: address, nor an http: address on this device",
                                remote.url
                            ));
                        }
                    }
                    if oauth
                        .scopes
                        .iter()
                        .flatten()
                        .any(|scope| scope.is_empty() || scope.contains(char::is_whitespace))
                    {
                        problems.push(format!(
                            "\"mcp\" entry {} names a scope that is empty or holds a space",
                            remote.url
                        ));
                    }
                }
            }
            McpServerDeclaration::Bundled(bundled) => {
                let entry = &bundled.entry;
                let script = [".js", ".cjs", ".mjs"].iter().any(|e| entry.ends_with(e));
                if !inside_package(entry) || !script {
                    problems.push(format!(
                        "\"mcp\" names {entry}, which is not a JavaScript file in the package"
                    ));
                }
                if bundled.env.as_ref().is_some_and(Vec::is_empty) {
                    problems.push(format!("\"mcp\" entry {entry} names no \"env\""));
                }
                for name in bundled.env.iter().flatten() {
                    if !is_env_name(name) {
                        problems.push(format!(
                            "\"mcp\" entry {entry} names \"{name}\", which is not an environment variable"
                        ));
                    }
                }
            }
        }
    }
    let keys: Vec<&str> = servers
        .iter()
        .map(|server| match server {
            McpServerDeclaration::Remote(remote) => remote.url.as_str(),
            McpServerDeclaration::Bundled(bundled) => bundled.entry.as_str(),
        })
        .collect();
    problems.extend(twice(&keys, "\"mcp\""));
    problems
}

/// Whether an OAuth scope is empty or holds a space.
fn bad_scope(scope: &str) -> bool {
    scope.is_empty() || scope.contains(char::is_whitespace)
}

/// The problems of the accounts an app uses and of the kinds of account a
/// package adds: a kind Hearthscale names taken again, an id outside the
/// package's own, one that reaches every host, an OAuth kind without its
/// sign-in, a filled-in kind with no field the person must fill that names
/// the account.
fn account_checks(m: &Manifest) -> Vec<String> {
    let mut problems = Vec::new();
    let needs = m.accounts.as_deref().unwrap_or_default();
    for need in needs {
        let at = format!("\"accounts\" entry {}", need.provider);
        if need.purpose.trim().is_empty() {
            problems.push(format!("{at} names an empty \"purpose\""));
        }
        if need.scopes.iter().flatten().any(|s| bad_scope(s)) {
            problems.push(format!("{at} names a scope that is empty or holds a space"));
        }
    }
    let used: Vec<&str> = needs.iter().map(|n| n.provider.as_str()).collect();
    problems.extend(twice(&used, "\"accounts\""));
    let providers = m.providers.as_deref().unwrap_or_default();
    for provider in providers {
        let at = format!("\"providers\" entry {}", provider.id);
        if PROVIDERS.iter().any(|own| own.id == provider.id) {
            problems.push(format!(
                "{at} takes the id of a kind of account Hearthscale names"
            ));
        }
        if provider.id != m.id && !provider.id.starts_with(&format!("{}-", m.id)) {
            problems.push(format!(
                "{at} is neither the package's id nor an id that starts with \"{}-\"",
                m.id
            ));
        }
        if provider.hosts.iter().any(|h| h.0 == "*") {
            problems.push(format!(
                "{at} names \"*\" in \"hosts\", which covers every host"
            ));
        }
        match provider.kind {
            AccountKind::Oauth => {
                if provider.fields.is_some() {
                    problems.push(format!("{at} signs in with OAuth and names \"fields\""));
                }
                let Some(oauth) = &provider.oauth else {
                    problems.push(format!("{at} signs in with OAuth and names no \"oauth\""));
                    continue;
                };
                if oauth.client_id.trim().is_empty() {
                    problems.push(format!("{at} names an empty \"oauth.clientId\""));
                }
                for endpoint in [
                    Some(&oauth.issuer),
                    Some(&oauth.authorization),
                    Some(&oauth.token),
                    oauth.revocation.as_ref(),
                    Some(&oauth.userinfo),
                ]
                .into_iter()
                .flatten()
                {
                    if !reachable_url(endpoint) {
                        problems.push(format!(
                            "{at} names {endpoint}, which is not an https: address, nor an http: address on this device"
                        ));
                    }
                }
                if oauth.scopes.iter().any(|s| bad_scope(s)) {
                    problems.push(format!("{at} names a scope that is empty or holds a space"));
                }
            }
            AccountKind::Fields => {
                if provider.oauth.is_some() {
                    problems.push(format!("{at} is filled in and names \"oauth\""));
                }
                let fields = provider.fields.as_deref().unwrap_or_default();
                let named = fields
                    .iter()
                    .find(|f| f.kind == AccountFieldKind::Text)
                    .is_some_and(|f| f.optional != Some(true));
                if !named {
                    problems.push(format!(
                        "{at} names no \"text\" field first that the person must fill, which names the account"
                    ));
                }
                let names: Vec<&str> = fields.iter().map(|f| f.name.as_str()).collect();
                problems.extend(twice(&names, &format!("{at} \"fields\"")));
            }
        }
    }
    let ids: Vec<&str> = providers.iter().map(|p| p.id.as_str()).collect();
    problems.extend(twice(&ids, "\"providers\""));
    problems
}

/// The fields a connector's `app.json` holds beside `mcp`: the ones that
/// name and list the package, and the environment its bundled server runs
/// in.
const CONNECTOR_FIELDS: [&str; 14] = [
    "$schema",
    "id",
    "name",
    "version",
    "api",
    "hearthscale",
    "description",
    "icon",
    "license",
    "categories",
    "payment",
    "author",
    "environment",
    "mcp",
];

/// What a package holds, which decides how it installs: a surface placed
/// in the rail or a tab makes an app; MCP servers and nothing else beside
/// the fields that name and list the package make a connector; anything
/// else is a headless app, also one whose surfaces are placed only
/// `inline` or `modal`.
pub fn manifest_kind(manifest: &Manifest) -> ManifestKind {
    let shown = manifest.surfaces.iter().flatten().any(|s| {
        s.placements()
            .iter()
            .any(|p| matches!(p, Placement::Rail | Placement::Tab))
    });
    if shown {
        return ManifestKind::App;
    }
    let held = serde_json::to_value(manifest).expect("a manifest serializes");
    let fields = held.as_object().expect("a manifest is an object");
    let connector = manifest.mcp.is_some()
        && fields
            .keys()
            .all(|key| CONNECTOR_FIELDS.contains(&key.as_str()));
    if connector {
        ManifestKind::Connector
    } else {
        ManifestKind::Headless
    }
}

/// The MCP server a connector brings: a connector is one server, which
/// the person attaches to apps. Refuses a connector that names more.
pub fn connector_server(manifest: &Manifest) -> Result<&McpServerDeclaration, String> {
    match manifest.mcp.as_deref() {
        Some([server]) => Ok(server),
        servers => Err(format!(
            "app.json: a connector brings one MCP server, and \"mcp\" names {}",
            servers.map_or(0, <[McpServerDeclaration]>::len)
        )),
    }
}

/// Whether a manifest makes a headless app, whose tools, skills and
/// agents serve only the apps it is attached to.
pub fn is_headless(manifest: &Manifest) -> bool {
    manifest_kind(manifest) == ManifestKind::Headless
}

/// Whether a word is an app id: lowercase letters, digits and hyphens,
/// starting with a letter or a digit.
pub(crate) fn is_app_id(id: &str) -> bool {
    let mut chars = id.chars();
    chars
        .next()
        .is_some_and(|c| c.is_ascii_lowercase() || c.is_ascii_digit())
        && chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}
