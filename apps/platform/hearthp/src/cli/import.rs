//! `hearthscale import <dir>`: writes the `app.json` that makes an OpenAI
//! app's folder a Hearthscale app, and changes no other file in it. The
//! plugin's manifest, `plugin.json` or `.codex-plugin/plugin.json`, gives
//! the names, the icon, the examples and the skills; its MCP servers become
//! the app's `mcp`. Each server runs once, as the platform runs a bundled
//! server: in an isolate of the JS host, its folder to read, a home of its
//! own. The tools it lists, their `openai/ui` entrypoints and the
//! `_meta.ui` of their views give the surfaces, the `@` search, the network
//! hosts and the device permissions. A key with no Hearthscale counterpart
//! is printed with the reason, and nothing stands in for it.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::sync::{Arc, Mutex, PoisonError};

use apps::{folder_files, package_problems, parse_manifest};
use authority::secrets::platform_service;
use contract::app::MANIFEST_API;
use fence::relay::Relay;
use fence::{Fence, FenceOptions};
use indexmap::{IndexMap, IndexSet};
use jshost::servers::{ServerSpec, Servers};
use jshost::worker::{Worker, WorkerOptions};
use mcp::once::OneTime;
use mcp::{open_bundled, open_remote};
use ports::{Log, LogLevel};
use regex::Regex;
use serde_json::{Map, Value, json};
use toolkit::js;

use super::Outcome;
use crate::paths::{deny_read_roots, platform_data_root, worker_program};

type Json = Map<String, Value>;

/// The reason for a key Hearthscale has no field or behaviour for.
const NO_COUNTERPART: &str = "Hearthscale has no counterpart for this key";

/// Where a view the model opens shows first.
const INLINE_FIRST: &str =
    "a view the model opens shows inline first; the person or the view moves it into a tab";

/// The MIME type of an MCP Apps view document.
const VIEW_MIME: &str = "text/html;profile=mcp-app";

/// The manifest keys this command reads.
const MANIFEST_KEYS: [&str; 10] = [
    "$schema",
    "name",
    "version",
    "description",
    "author",
    "license",
    "skills",
    "mcpServers",
    "interface",
    "extensions",
];

/// Why each plugin key that maps to nothing maps to nothing.
const UNMAPPED: [(&str, &str); 14] = [
    (
        "homepage",
        "the Marketplace links the repository a release comes from",
    ),
    (
        "repository",
        "the Marketplace links the repository a release comes from",
    ),
    (
        "keywords",
        "a listing is found by its name, its description and its categories",
    ),
    (
        "apps",
        "it maps connectors registered with ChatGPT; an app reaches MCP servers through \"mcp\" alone",
    ),
    ("hooks", "Hearthscale runs no lifecycle hooks of a package"),
    (
        "onboardingSkill",
        "Hearthscale runs no skill when an app is installed; the skill stays one of the skills the app offers",
    ),
    (
        "longDescription",
        "the Marketplace shows the repository's README.md as the long text",
    ),
    ("composerIcon", "the composer shows no app's icon"),
    (
        "brandColor",
        "an app wears the person's theme and colourway, and has no colour of its own",
    ),
    (
        "capabilities",
        "the consent facts of the app say what it does",
    ),
    (
        "websiteURL",
        "the Marketplace links the repository a release comes from",
    ),
    (
        "privacyPolicyURL",
        "the Marketplace links the repository a release comes from",
    ),
    (
        "termsOfServiceURL",
        "the Marketplace links the repository a release comes from",
    ),
    (
        "screenshots",
        "the Marketplace shows the pictures in the repository's screenshots/ folder",
    ),
];

/// The `interface` keys this command maps.
const INTERFACE_KEYS: [&str; 7] = [
    "displayName",
    "shortDescription",
    "developerName",
    "category",
    "defaultPrompt",
    "logo",
    "logoDark",
];

/// MCP Apps' device permissions, by the names `app.json` gives them.
const PERMISSIONS: [(&str, &str); 4] = [
    ("camera", "camera"),
    ("microphone", "microphone"),
    ("geolocation", "geolocation"),
    ("clipboardWrite", "clipboard-write"),
];

/// The fields of a view's `_meta.ui.csp`, each a list of origins.
const CSP_FIELDS: [&str; 4] = [
    "connectDomains",
    "resourceDomains",
    "frameDomains",
    "baseUriDomains",
];

/// Where a surface appears, in the order a manifest lists them.
const PLACEMENTS: [&str; 4] = ["rail", "tab", "inline", "modal"];

/// The categories of a listing, each with the words the Marketplace shows.
const CATEGORIES: [(&str, &str); 18] = [
    ("chat", "Chat and assistants"),
    ("writing", "Writing"),
    ("coding", "Coding and developer tools"),
    ("research", "Research and knowledge"),
    ("notes", "Notes and documents"),
    ("productivity", "Productivity and tasks"),
    ("communication", "Communication"),
    ("data", "Data and spreadsheets"),
    ("finance", "Finance"),
    ("design", "Design and images"),
    ("audio", "Audio and music"),
    ("video", "Video"),
    ("games", "Games"),
    ("education", "Education"),
    ("health", "Health"),
    ("lifestyle", "Lifestyle"),
    ("automation", "Automation"),
    ("utilities", "Utilities"),
];

fn unmapped(key: &str) -> &'static str {
    UNMAPPED
        .iter()
        .find(|(k, _)| *k == key)
        .map_or(NO_COUNTERPART, |(_, why)| why)
}

/// An object under a key of an object.
fn object_at<'a>(value: Option<&'a Value>, key: &str) -> Option<&'a Json> {
    value?.as_object()?.get(key)?.as_object()
}

/// A text that is more than white space.
fn text_of(value: Option<&Value>) -> Option<String> {
    value
        .and_then(Value::as_str)
        .filter(|text| !js::trim(text).is_empty())
        .map(str::to_string)
}

/// The texts of a list, each more than white space.
fn texts_of(value: Option<&Value>) -> Vec<String> {
    value
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|v| text_of(Some(v)))
        .collect()
}

fn keys(object: Option<&Json>) -> Vec<String> {
    object.into_iter().flat_map(|o| o.keys().cloned()).collect()
}

/// The keys that map to nothing, each with its reason and the tools, views
/// or servers that carry it, so a key many tools carry reads as one line.
#[derive(Default)]
struct Notes {
    held: IndexMap<(String, String), IndexSet<String>>,
}

impl Notes {
    fn add(&mut self, key: &str, why: &str, at: Option<&str>) {
        let place = self
            .held
            .entry((key.to_string(), why.to_string()))
            .or_default();
        if let Some(at) = at {
            place.insert(at.to_string());
        }
    }

    fn lines(&self) -> Vec<String> {
        self.held
            .iter()
            .map(|((key, why), at)| {
                let at = if at.is_empty() {
                    String::new()
                } else {
                    format!(" ({})", at.iter().cloned().collect::<Vec<_>>().join(", "))
                };
                format!("{key}{at}: {why}")
            })
            .collect()
    }
}

/// The plugin's manifest and the block of OpenAI's own keys.
struct Plugin {
    file: &'static str,
    manifest: Json,
    openai: Json,
}

/// How this command reaches one server once.
enum Reach {
    Remote(String),
    Bundled { entry: String, env: Vec<String> },
}

/// One MCP server of the plugin as the app declares it.
struct Spec {
    name: String,
    declaration: Value,
    reach: Reach,
}

/// What one server answered.
struct Served {
    spec: Spec,
    capabilities: Value,
    tools: Vec<Value>,
    /// Each `ui://` view: its `_meta`, the read's over the listing's, and
    /// its document.
    views: IndexMap<String, (Json, String)>,
}

/// A path in the words POSIX's `normalize` gives it, with no trailing
/// slash.
fn posix_normalize(path: &str) -> String {
    let absolute = path.starts_with('/');
    let mut parts: Vec<&str> = Vec::new();
    for part in path.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                if parts.last().is_some_and(|p| *p != "..") {
                    parts.pop();
                } else if !absolute {
                    parts.push("..");
                }
            }
            part => parts.push(part),
        }
    }
    let joined = parts.join("/");
    match (absolute, joined.is_empty()) {
        (true, _) => format!("/{joined}"),
        (false, true) => ".".into(),
        (false, false) => joined,
    }
}

/// A path the plugin names, as a path inside its folder with forward
/// slashes and no leading `./`; none for one that leaves the folder.
fn inside(path: &str) -> Option<String> {
    let normal = posix_normalize(&path.replace('\\', "/"));
    let normal = normal.trim_end_matches('/');
    let drive = normal
        .as_bytes()
        .get(..2)
        .is_some_and(|b| b[0].is_ascii_alphabetic() && b[1] == b':');
    if normal == ".." || normal.starts_with("../") || normal.starts_with('/') || drive {
        return None;
    }
    Some(if normal == "." { "" } else { normal }.to_string())
}

/// A path the plugin names in a field, inside its folder; none for an
/// empty one.
fn path_at(value: Option<&Value>) -> Option<String> {
    text_of(value)
        .and_then(|text| inside(&text))
        .filter(|path| !path.is_empty())
}

/// Whether an app shows a picture: `icon.svg`, `icon.png` or a file under
/// `assets/`.
fn shown(path: &str) -> bool {
    path == "icon.svg" || path == "icon.png" || path.starts_with("assets/")
}

fn read_json(path: &Path) -> Result<Option<Json>, String> {
    if !path.exists() {
        return Ok(None);
    }
    let text = std::fs::read_to_string(path).map_err(|e| e.to_string())?;
    match serde_json::from_str::<Value>(&text).map_err(|e| e.to_string())? {
        Value::Object(object) => Ok(Some(object)),
        _ => Err(format!("{} is not a JSON object", path.display())),
    }
}

/// The manifest: the portable `plugin.json`, else
/// `.codex-plugin/plugin.json`. OpenAI's keys are the portable manifest's
/// `extensions["com.openai"]`; without it, the `.codex-plugin` manifest
/// supplies them, with `interface`, `apps` and `hooks` at its top level.
fn read_plugin(dir: &Path) -> Result<Plugin, String> {
    let portable = read_json(&dir.join("plugin.json"))?;
    let codex = read_json(&dir.join(".codex-plugin").join("plugin.json"))?;
    let overlay = codex.as_ref().map(|codex| {
        let mut overlay: Json = ["interface", "apps", "hooks"]
            .iter()
            .filter_map(|key| codex.get(*key).map(|v| (key.to_string(), v.clone())))
            .collect();
        if let Some(openai) = object_at(codex.get("extensions"), "com.openai") {
            overlay.extend(openai.clone());
        }
        overlay
    });
    let openai = portable
        .as_ref()
        .and_then(|p| object_at(p.get("extensions"), "com.openai"))
        .cloned()
        .or(overlay)
        .unwrap_or_default();
    let file = if portable.is_some() {
        "plugin.json"
    } else {
        ".codex-plugin/plugin.json"
    };
    let manifest = portable.or(codex).ok_or_else(|| {
        format!(
            "{} holds no plugin.json and no .codex-plugin/plugin.json",
            dir.display()
        )
    })?;
    Ok(Plugin {
        file,
        manifest,
        openai,
    })
}

/// The notes on the manifest's own keys and its `interface`.
fn manifest_notes(plugin: &Plugin, iface: &Json, notes: &mut Notes) {
    for key in plugin.manifest.keys() {
        if !MANIFEST_KEYS.contains(&key.as_str()) {
            notes.add(key, unmapped(key), None);
        }
    }
    let extensions = plugin.manifest.get("extensions").and_then(Value::as_object);
    for key in keys(extensions) {
        if key != "com.openai" {
            notes.add(&format!("extensions[\"{key}\"]"), NO_COUNTERPART, None);
        }
    }
    for key in plugin.openai.keys() {
        if key != "interface" {
            notes.add(key, unmapped(key), None);
        }
    }
    for key in iface.keys() {
        if !INTERFACE_KEYS.contains(&key.as_str()) {
            notes.add(&format!("interface.{key}"), unmapped(key), None);
        }
    }
}

/// The plugin's MCP servers by name: the file or the object its manifest
/// names in `mcpServers`, else `mcp.json`, else `.mcp.json`.
fn server_entries(dir: &Path, manifest: &Json) -> Result<Vec<(String, Json)>, String> {
    let file = match manifest.get("mcpServers") {
        Some(Value::String(named)) => {
            let path = inside(named)
                .ok_or_else(|| format!("\"mcpServers\" names {named}, which leaves the folder"))?;
            read_json(&dir.join(path))?.ok_or_else(|| {
                format!("\"mcpServers\" names {named}, which is not in the folder")
            })?
        }
        Some(Value::Object(named)) => {
            let mut file = Json::new();
            file.insert("mcpServers".into(), Value::Object(named.clone()));
            file
        }
        _ => match read_json(&dir.join("mcp.json"))? {
            Some(file) => file,
            None => read_json(&dir.join(".mcp.json"))?.unwrap_or_default(),
        },
    };
    let servers = file.get("mcpServers").and_then(Value::as_object);
    Ok(servers
        .into_iter()
        .flatten()
        .filter_map(|(name, spec)| spec.as_object().map(|s| (name.clone(), s.clone())))
        .collect())
}

/// The last part of a program's path, by either separator.
fn base_name(command: &str) -> &str {
    command.rsplit(['/', '\\']).next().unwrap_or(command)
}

/// The app's declaration of one server, or none with the reason noted. A
/// local server maps when it is Node running one JavaScript file in the
/// folder, and starts here with the values its `env` names taken from
/// this command's environment; a remote one maps when it speaks
/// Streamable HTTP.
fn map_server(name: &str, spec: &Json, notes: &mut Notes) -> Option<Spec> {
    let key = format!("mcpServers.{name}");
    if let Some(url) = text_of(spec.get("url")) {
        let kind = spec.get("type");
        if kind.is_some_and(|t| t != "http" && t != "streamable-http") {
            notes.add(
                &format!("{key}.type"),
                "Hearthscale reaches a remote MCP server over Streamable HTTP",
                None,
            );
            return None;
        }
        if spec.contains_key("headers") {
            notes.add(
                &format!("{key}.headers"),
                "Hearthscale sends no fixed headers; a remote server that needs a sign-in uses OAuth",
                None,
            );
        }
        return Some(Spec {
            name: name.to_string(),
            declaration: json!({ "url": url }),
            reach: Reach::Remote(url),
        });
    }
    let program = text_of(spec.get("command"))
        .map(|command| {
            let base = base_name(&command).to_lowercase();
            base.strip_suffix(".exe").unwrap_or(&base).to_string()
        })
        .unwrap_or_default();
    let args = texts_of(spec.get("args"));
    let entry = match args.as_slice() {
        [arg] => {
            let cwd = text_of(spec.get("cwd")).unwrap_or_else(|| ".".into());
            inside(&posix_normalize(&format!("{cwd}/{arg}"))).filter(|e| !e.is_empty())
        }
        _ => None,
    };
    let entry = match entry {
        Some(entry)
            if program == "node"
                && [".js", ".cjs", ".mjs"]
                    .iter()
                    .any(|ext| entry.ends_with(ext)) =>
        {
            entry
        }
        _ => {
            notes.add(
                &key,
                "Hearthscale runs a local MCP server as one JavaScript file of the package on its own Node, with no other program and no arguments",
                None,
            );
            return None;
        }
    };
    if spec.contains_key("cwd") {
        notes.add(
            &format!("{key}.cwd"),
            "the platform starts a bundled server in the app's data folder, so the server reads its own files relative to its entry",
            None,
        );
    }
    let env = keys(spec.get("env").and_then(Value::as_object));
    if !env.is_empty() {
        notes.add(
            &format!("{key}.env"),
            &format!(
                "the values are not carried: the person enters {} as secrets of the app",
                env.join(", ")
            ),
            None,
        );
    }
    notes.add(
        &key,
        "the server reaches only the hosts \"environment.network\" names, and OpenAI's package names none for it",
        None,
    );
    let mut declaration = json!({ "entry": entry });
    if !env.is_empty() {
        declaration["env"] = json!(env);
    }
    Some(Spec {
        name: name.to_string(),
        declaration,
        reach: Reach::Bundled { entry, env },
    })
}

/// The `ui://` view a tool renders its results in.
fn view_of(tool: &Value) -> Option<String> {
    object_at(tool.get("_meta"), "ui")
        .and_then(|ui| ui.get("resourceUri"))
        .and_then(Value::as_str)
        .filter(|uri| uri.starts_with("ui://"))
        .map(str::to_string)
}

/// A listing's `_meta` with a read's over it, the `ui` and `openai/ui`
/// objects merged key by key.
fn merged_meta(listed: Option<&Json>, read: Option<&Json>) -> Json {
    let mut merged: Json = listed.cloned().unwrap_or_default();
    merged.extend(read.cloned().unwrap_or_default());
    for key in ["ui", "openai/ui"] {
        let at = |meta: Option<&Json>| {
            meta.and_then(|m| m.get(key))
                .and_then(Value::as_object)
                .cloned()
        };
        let mut inner = at(listed).unwrap_or_default();
        inner.extend(at(read).unwrap_or_default());
        if !inner.is_empty() {
            merged.insert(key.into(), Value::Object(inner));
        }
    }
    merged
}

/// The last lines a server wrote on its standard error, kept for the
/// words of a listing that failed.
struct Said {
    lines: Mutex<HashMap<String, String>>,
}

impl Log for Said {
    fn write(&self, source: &str, _level: LogLevel, message: &str) {
        let mut lines = self.lines.lock().unwrap_or_else(PoisonError::into_inner);
        let said = lines.entry(source.to_string()).or_default();
        said.push_str(message);
        said.push('\n');
        let keep = js::length(said).saturating_sub(2000);
        *said = js::slice_from(said, keep);
    }
}

/// The JS host the plugin's bundled servers run in, started on the first
/// one; its worker runs outside the fence, as the command itself does.
struct Host {
    worker: Arc<Worker>,
    servers: Arc<Servers>,
}

fn host(said: Arc<Said>) -> Result<Host, String> {
    let data_root = platform_data_root()?;
    let log: Arc<dyn Log> = said;
    let fence = Arc::new(Fence::new(FenceOptions {
        deny_read: deny_read_roots(&data_root),
        app_data_dir: data_root.join("app-data"),
        keychain_service: platform_service(&data_root),
        daemon_port: 0,
        host: Vec::new(),
        log: log.clone(),
        data_root,
    }));
    let worker = Arc::new(Worker::new(WorkerOptions {
        program: worker_program().map_err(|e| e.to_string())?,
        fence,
        log: log.clone(),
    }));
    let relay = Arc::new(Relay::new(log.clone(), 0));
    let servers = Servers::new(worker.clone(), relay, log);
    Ok(Host { worker, servers })
}

/// A folder of its own under the system's temp folder, removed when this
/// is dropped.
struct Home(PathBuf);

impl Drop for Home {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn make_home() -> Result<Home, String> {
    let dir = std::env::temp_dir().join(format!(
        "hearthscale-import-{}",
        toolkit::ids::random_hex(4)
    ));
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let real = dunce::canonicalize(&dir).map_err(|e| e.to_string())?;
    Ok(Home(real))
}

/// Starts one server, reads what it lists and the `_meta` of its views,
/// and stops it.
async fn read_server(
    spec: Spec,
    folder: &Path,
    servers: Option<&Servers>,
    said: &Said,
) -> Result<Served, String> {
    let label = format!("import:{}", spec.name);
    let home = make_home()?;
    let reading = async {
        let opened = match &spec.reach {
            Reach::Remote(url) => open_remote(url)?,
            Reach::Bundled { entry, env } => {
                let servers = servers.ok_or("the JS host is not running")?;
                let mut values = vec![
                    ("HOME".to_string(), "/home".to_string()),
                    ("USERPROFILE".to_string(), "/home".to_string()),
                ];
                values.extend(
                    env.iter()
                        .filter_map(|name| std::env::var(name).ok().map(|v| (name.clone(), v))),
                );
                open_bundled(
                    servers,
                    ServerSpec {
                        label: label.clone(),
                        app: spec.name.clone(),
                        network: Vec::new(),
                        package: folder.to_path_buf(),
                        entry: entry.clone(),
                        readable: Vec::new(),
                        data: home.0.clone(),
                        env: values,
                    },
                )
                .await?
            }
        };
        let client = OneTime::connect(opened, "hearthscale-import", "1").await?;
        let listing = async {
            let capabilities = client.capabilities();
            let tools = client.tools().await?;
            let mut listed: HashMap<String, Json> = HashMap::new();
            let mut uris: IndexSet<String> = tools.iter().filter_map(view_of).collect();
            if matches!(capabilities.get("resources"), Some(Value::Object(_))) {
                for resource in client.resources().await? {
                    let uri = resource
                        .get("uri")
                        .and_then(Value::as_str)
                        .unwrap_or_default();
                    if let Some(meta) = resource.get("_meta").and_then(Value::as_object) {
                        listed.insert(uri.to_string(), meta.clone());
                    }
                    if resource.get("mimeType").and_then(Value::as_str) == Some(VIEW_MIME)
                        && uri.starts_with("ui://")
                    {
                        uris.insert(uri.to_string());
                    }
                }
            }
            let mut views = IndexMap::new();
            for uri in uris {
                let read = client.read(&uri).await?;
                let contents: Vec<Value> = read
                    .get("contents")
                    .and_then(Value::as_array)
                    .cloned()
                    .unwrap_or_default();
                let content = contents
                    .iter()
                    .find(|c| c.get("uri").and_then(Value::as_str) == Some(uri.as_str()))
                    .or(contents.first());
                let meta = merged_meta(
                    listed.get(&uri),
                    content
                        .and_then(|c| c.get("_meta"))
                        .and_then(Value::as_object),
                );
                let document = content
                    .and_then(|c| c.get("text"))
                    .and_then(Value::as_str)
                    .unwrap_or_default()
                    .to_string();
                views.insert(uri, (meta, document));
            }
            Ok::<_, String>((capabilities, tools, views))
        }
        .await;
        client.close().await;
        listing
    };
    match reading.await {
        Ok((capabilities, tools, views)) => Ok(Served {
            spec,
            capabilities,
            tools,
            views,
        }),
        Err(reason) => {
            let lines = said.lines.lock().unwrap_or_else(PoisonError::into_inner);
            let said = lines.get(&label).map(|s| js::trim(s)).unwrap_or_default();
            let said = if said.is_empty() {
                String::new()
            } else {
                format!("\n{said}")
            };
            Err(format!(
                "the MCP server \"{}\" did not answer its listing: {reason}{said}",
                spec.name
            ))
        }
    }
}

/// A surface id from a tool's name: `cad.listParts` is `cad-list-parts`.
fn surface_id(name: &str) -> String {
    let mut spaced = String::new();
    let mut previous: Option<char> = None;
    for c in name.chars() {
        if c.is_ascii_uppercase()
            && previous.is_some_and(|p| p.is_ascii_lowercase() || p.is_ascii_digit())
        {
            spaced.push('-');
        }
        spaced.push(c);
        previous = Some(c);
    }
    let lower = spaced.to_lowercase();
    let mut id = String::new();
    let mut gap = false;
    for c in lower.chars() {
        if c.is_ascii_lowercase() || c.is_ascii_digit() {
            if gap && !id.is_empty() {
                id.push('-');
            }
            gap = false;
            id.push(c);
        } else {
            gap = true;
        }
    }
    id
}

/// The notes on the `openai/*` keys of each server's capabilities and each
/// tool's `_meta`, and the `@` search: the first tool that
/// `openai/extensions` marks with `mentions/search`.
fn tool_notes(served: &[Served], notes: &mut Notes) -> Option<String> {
    let mut mentions: Option<String> = None;
    for served in served {
        for block in ["extensions", "experimental"] {
            for key in keys(object_at(Some(&served.capabilities), block)) {
                if key == "openai/settings" {
                    notes.add(
                        "capabilities[\"openai/settings\"]",
                        "the server keeps its own settings, and Hearthscale's settings page shows the settings an app.json declares; the OpenAI app's settings stay in its own views",
                        Some(&served.spec.name),
                    );
                } else if key.starts_with("openai/") {
                    notes.add(
                        &format!("capabilities[\"{key}\"]"),
                        NO_COUNTERPART,
                        Some(&served.spec.name),
                    );
                }
            }
        }
        for tool in &served.tools {
            let name = tool.get("name").and_then(Value::as_str).unwrap_or_default();
            let meta = tool.get("_meta");
            for key in keys(meta.and_then(Value::as_object)) {
                if key == "openai/iconStyle" {
                    notes.add(
                        "_meta[\"openai/iconStyle\"]",
                        "the rail shows the app's icon as it is",
                        Some(name),
                    );
                } else if key.starts_with("openai/")
                    && key != "openai/ui"
                    && key != "openai/extensions"
                {
                    notes.add(&format!("_meta[\"{key}\"]"), NO_COUNTERPART, Some(name));
                }
            }
            for key in keys(object_at(meta, "openai/ui")) {
                if key == "preferredModelDisplayMode" {
                    notes.add(
                        "_meta[\"openai/ui\"].preferredModelDisplayMode",
                        INLINE_FIRST,
                        Some(name),
                    );
                } else if key != "entrypoints" {
                    notes.add(
                        &format!("_meta[\"openai/ui\"].{key}"),
                        NO_COUNTERPART,
                        Some(name),
                    );
                }
            }
            for key in keys(object_at(meta, "openai/extensions")) {
                if key != "mentions/search" {
                    notes.add(
                        &format!("_meta[\"openai/extensions\"][\"{key}\"]"),
                        NO_COUNTERPART,
                        Some(name),
                    );
                } else if let Some(first) = &mentions {
                    notes.add(
                        "_meta[\"openai/extensions\"][\"mentions/search\"]",
                        &format!("an app has one @ search, {first}"),
                        Some(name),
                    );
                } else {
                    mentions = Some(name.to_string());
                }
            }
        }
    }
    mentions
}

/// One view surface per tool with `openai/ui` entrypoints: `global` takes
/// the rail, the first one only, with its quick action; `thread` and
/// `settings` list the surface in the launcher; `file` lists it there too
/// and opens the extensions it names.
fn surfaces_of(served: &[Served], notes: &mut Notes) -> Vec<Value> {
    let mut surfaces = Vec::new();
    let mut ids: IndexSet<String> = IndexSet::new();
    let mut opened: IndexSet<String> = IndexSet::new();
    let mut rail = false;
    for tool in served.iter().flat_map(|s| s.tools.iter()) {
        let name = tool.get("name").and_then(Value::as_str).unwrap_or_default();
        let meta = tool.get("_meta");
        let Some(entrypoints) = object_at(meta, "openai/ui")
            .and_then(|ui| ui.get("entrypoints"))
            .and_then(Value::as_array)
            .filter(|e| !e.is_empty())
        else {
            continue;
        };
        let Some(view) = view_of(tool) else {
            notes.add(
                "entrypoints",
                "the tool names no ui:// view in \"_meta.ui.resourceUri\"",
                Some(name),
            );
            continue;
        };
        let mut placements: IndexSet<&str> = IndexSet::new();
        let mut opens: Vec<String> = Vec::new();
        let mut quick_actions: Vec<Value> = Vec::new();
        for entry in entrypoints.iter().filter_map(Value::as_object) {
            let kind = entry.get("type").map_or("undefined".into(), js::string_of);
            match kind.as_str() {
                "global" => {
                    let quick = entry.get("quickAction").and_then(Value::as_object);
                    if !rail {
                        rail = true;
                        placements.insert("rail");
                    } else {
                        placements.insert("tab");
                        notes.add(
                            "global entrypoint",
                            "one surface of an app takes the rail; this one opens from the launcher",
                            Some(name),
                        );
                    }
                    let target = quick
                        .and_then(|q| q.get("target"))
                        .and_then(Value::as_object);
                    let title = text_of(quick.and_then(|q| q.get("title")));
                    let tool_name = text_of(target.and_then(|t| t.get("name")));
                    let to_tool = target
                        .and_then(|t| t.get("type"))
                        .is_some_and(|t| t == "tool");
                    match (quick, title, tool_name) {
                        (Some(quick), Some(title), Some(tool_name))
                            if placements.contains("rail") && to_tool =>
                        {
                            let mut action = json!({ "title": title, "tool": tool_name });
                            if let Some(args) = target
                                .and_then(|t| t.get("arguments"))
                                .and_then(Value::as_object)
                                .filter(|a| !a.is_empty())
                            {
                                action["args"] = Value::Object(args.clone());
                            }
                            quick_actions.push(action);
                            if quick.contains_key("icons") {
                                notes.add(
                                    "quickAction.icons",
                                    "a quick action is a row of the rail button's menu, which shows no icon",
                                    Some(name),
                                );
                            }
                        }
                        (Some(_), _, _) => notes.add(
                            "quickAction",
                            "a quick action calls a tool from the rail button",
                            Some(name),
                        ),
                        _ => {}
                    }
                }
                "thread" => {
                    placements.insert("tab");
                }
                "file" => {
                    placements.insert("tab");
                    for extension in texts_of(entry.get("extensions")) {
                        let extension = extension.to_lowercase();
                        if opened.contains(&extension) {
                            notes.add(
                                "file entrypoint",
                                &format!("another surface opens {extension}"),
                                Some(name),
                            );
                        } else {
                            opened.insert(extension.clone());
                            opens.push(extension);
                        }
                    }
                }
                "settings" => {
                    placements.insert("tab");
                    notes.add(
                        "settings entrypoint",
                        "the settings page opens an app's view only from a button among the settings its app.json declares; the view opens from the launcher",
                        Some(name),
                    );
                    if entry.contains_key("searchTerms") {
                        notes.add(
                            "settings entrypoint searchTerms",
                            NO_COUNTERPART,
                            Some(name),
                        );
                    }
                }
                other => notes.add(
                    &format!("entrypoint \"{other}\""),
                    NO_COUNTERPART,
                    Some(name),
                ),
            }
        }
        if placements.is_empty() {
            continue;
        }
        if tool.get("icons").is_some() {
            notes.add(
                "icons",
                "a surface's icon is a file of the package; the surface shows the app's icon",
                Some(name),
            );
        }
        let base = surface_id(name);
        let mut id = base.clone();
        let mut n = 2;
        while ids.contains(&id) {
            id = format!("{base}-{n}");
            n += 1;
        }
        ids.insert(id.clone());
        let title = tool
            .get("title")
            .filter(|t| !t.is_null())
            .or_else(|| {
                tool.get("annotations")
                    .and_then(|a| a.get("title"))
                    .filter(|t| !t.is_null())
            })
            .cloned()
            .unwrap_or_else(|| Value::String(name.to_string()));
        let mut surface = json!({
            "id": id,
            "kind": "view",
            "title": title,
            "entry": view,
            "tool": name,
            "placements": PLACEMENTS.iter().filter(|p| placements.contains(*p)).collect::<Vec<_>>(),
        });
        if !quick_actions.is_empty() {
            surface["quickActions"] = Value::Array(quick_actions);
        }
        if !opens.is_empty() {
            surface["opens"] = json!(opens);
        }
        surfaces.push(surface);
    }
    surfaces
}

/// The host an origin of a view's CSP names, as `environment.network`
/// writes it, without the port its scheme implies; none for an origin
/// that is not a web or socket address.
fn host_of(origin: &str) -> Option<String> {
    static ORIGIN: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    let pattern = ORIGIN.get_or_init(|| {
        Regex::new(r"(?i)^(?:(https?|wss?)://)?(\*\.)?([a-z0-9.-]+)(?::(\d+))?/?$")
            .expect("a fixed pattern")
    });
    let found = pattern.captures(js::trim(origin))?;
    let scheme = found.get(1).map_or("https", |m| m.as_str());
    let wild = found.get(2).map_or("", |m| m.as_str());
    let host = found[3].to_lowercase();
    let implied = if scheme.eq_ignore_ascii_case("https") || scheme.eq_ignore_ascii_case("wss") {
        "443"
    } else {
        "80"
    };
    let port = match found.get(4).map(|m| m.as_str()) {
        Some(port) if port != implied => format!(":{port}"),
        _ => String::new(),
    };
    Some(format!("{wild}{host}{port}"))
}

/// What the views ask of the host: the hosts of their CSP, the device
/// permissions of their `_meta.ui`, and `files.open` for a view whose
/// document names `openai/files/open`, which the host offers a view only
/// when its app names `files.open` in `uses`.
fn view_needs(served: &[Served], notes: &mut Notes) -> (Vec<String>, Vec<String>, bool) {
    let mut network: IndexSet<String> = IndexSet::new();
    let mut permissions: IndexSet<String> = IndexSet::new();
    let mut opens_files = false;
    for (uri, (meta, document)) in served.iter().flat_map(|s| s.views.iter()) {
        let uri = Some(uri.as_str());
        if document.contains("openai/files/open") {
            opens_files = true;
        }
        let empty = Json::new();
        let ui = meta.get("ui").and_then(Value::as_object).unwrap_or(&empty);
        for (field, origins) in ui
            .get("csp")
            .and_then(Value::as_object)
            .into_iter()
            .flatten()
        {
            if !CSP_FIELDS.contains(&field.as_str()) {
                notes.add(&format!("_meta.ui.csp.{field}"), NO_COUNTERPART, uri);
                continue;
            }
            for origin in texts_of(Some(origins)) {
                match host_of(&origin) {
                    Some(host) => {
                        network.insert(host);
                    }
                    None => notes.add(
                        &format!("_meta.ui.csp.{field}"),
                        &format!("{origin} is not a web address"),
                        uri,
                    ),
                }
            }
        }
        for name in keys(ui.get("permissions").and_then(Value::as_object)) {
            match PERMISSIONS.iter().find(|(n, _)| *n == name) {
                Some((_, permission)) => {
                    permissions.insert(permission.to_string());
                }
                None => notes.add(&format!("_meta.ui.permissions.{name}"), NO_COUNTERPART, uri),
            }
        }
        if ui.contains_key("domain") {
            notes.add(
                "_meta.ui.domain",
                "a view runs on its app's own origin",
                uri,
            );
        }
        for (key, value) in meta
            .get("openai/ui")
            .and_then(Value::as_object)
            .into_iter()
            .flatten()
        {
            if key == "preferredDisplayMode" {
                if value != "inline" {
                    notes.add(
                        "_meta[\"openai/ui\"].preferredDisplayMode",
                        INLINE_FIRST,
                        uri,
                    );
                }
            } else if key != "availableDisplayModes" {
                notes.add(&format!("_meta[\"openai/ui\"].{key}"), NO_COUNTERPART, uri);
            }
        }
        for key in meta.keys() {
            if key.starts_with("openai/") && key != "openai/ui" {
                notes.add(&format!("_meta[\"{key}\"]"), NO_COUNTERPART, uri);
            }
        }
    }
    let mut network: Vec<String> = network.into_iter().collect();
    js::sort(&mut network);
    let mut permissions: Vec<String> = permissions.into_iter().collect();
    js::sort(&mut permissions);
    (network, permissions, opens_files)
}

/// The app's icon: `logo`, with `logoDark` for the dark scheme.
fn icon_of(iface: &Json, notes: &mut Notes) -> Option<Value> {
    let logo = path_at(iface.get("logo"));
    let dark = path_at(iface.get("logoDark"));
    for (key, path) in [("logo", &logo), ("logoDark", &dark)] {
        if let Some(path) = path.as_deref().filter(|p| !shown(p)) {
            notes.add(
                &format!("interface.{key}"),
                &format!(
                    "{path} is not icon.svg, icon.png or a file under assets/, the pictures an app shows"
                ),
                None,
            );
        }
    }
    let logo = logo.filter(|l| shown(l))?;
    Some(match dark.filter(|d| shown(d) && *d != logo) {
        Some(dark) => json!({ "light": logo, "dark": dark }),
        None => Value::String(logo),
    })
}

/// The category whose key, or a part of whose words, an OpenAI category
/// names: "Developer Tools" is `coding`, "Coding and developer tools".
fn category_of(name: &str) -> Option<&'static str> {
    let wanted = js::trim(name).to_lowercase();
    CATEGORIES
        .iter()
        .find(|(key, words)| {
            *key == wanted || words.to_lowercase().split(" and ").any(|w| w == wanted)
        })
        .map(|(key, _)| *key)
}

/// The skill folders: the manifest's `skills`, else `skills/`, which a
/// portable plugin holds its skills in.
fn skills_of(dir: &Path, manifest: &Json) -> Vec<String> {
    let paths = match manifest.get("skills") {
        Some(Value::String(named)) => vec![named.clone()],
        Some(named @ Value::Array(_)) => texts_of(Some(named)),
        _ if dir.join("skills").exists() => vec!["skills".into()],
        _ => Vec::new(),
    };
    paths
        .iter()
        .filter_map(|path| inside(path).filter(|p| !p.is_empty()))
        .collect()
}

fn count(n: usize, word: &str) -> String {
    format!("{n} {word}{}", if n == 1 { "" } else { "s" })
}

pub async fn import(dir: &Path) -> Outcome {
    let target = dir.join("app.json");
    if target.exists() {
        return Err(format!(
            "{} exists; remove it to import the folder again",
            target.display()
        ));
    }
    let plugin = read_plugin(dir)?;
    let manifest = &plugin.manifest;
    let iface = plugin
        .openai
        .get("interface")
        .and_then(Value::as_object)
        .or_else(|| manifest.get("interface").and_then(Value::as_object))
        .cloned()
        .unwrap_or_default();
    let mut notes = Notes::default();
    manifest_notes(&plugin, &iface, &mut notes);

    let specs: Vec<Spec> = server_entries(dir, manifest)?
        .iter()
        .filter_map(|(name, spec)| map_server(name, spec, &mut notes))
        .collect();
    let folder = dunce::canonicalize(dir).map_err(|e| e.to_string())?;
    let said = Arc::new(Said {
        lines: Mutex::new(HashMap::new()),
    });
    let bundled = specs
        .iter()
        .any(|spec| matches!(spec.reach, Reach::Bundled { .. }));
    let host = if bundled {
        Some(host(said.clone())?)
    } else {
        None
    };
    let mut served = Vec::new();
    let mut failed = None;
    for spec in specs {
        match read_server(spec, &folder, host.as_ref().map(|h| &*h.servers), &said).await {
            Ok(one) => served.push(one),
            Err(words) => {
                failed = Some(words);
                break;
            }
        }
    }
    if let Some(host) = &host {
        host.worker.close().await;
    }
    if let Some(words) = failed {
        return Err(words);
    }
    let mentions = tool_notes(&served, &mut notes);
    let surfaces = surfaces_of(&served, &mut notes);
    let (network, permissions, opens_files) = view_needs(&served, &mut notes);

    let category = text_of(iface.get("category"));
    let categories = category.as_deref().and_then(category_of);
    if let Some(category) = category.as_deref().filter(|_| categories.is_none()) {
        let keys: Vec<&str> = CATEGORIES.iter().map(|(key, _)| *key).collect();
        notes.add(
            "interface.category",
            &format!(
                "\"{category}\" is none of the categories {}",
                keys.join(", ")
            ),
            None,
        );
    }
    let icon = icon_of(&iface, &mut notes);
    let skills = skills_of(dir, manifest);
    let author = text_of(iface.get("developerName"))
        .or_else(|| {
            text_of(
                manifest
                    .get("author")
                    .and_then(Value::as_object)
                    .and_then(|a| a.get("name")),
            )
        })
        .or_else(|| text_of(manifest.get("author")));
    let license = text_of(manifest.get("license"));
    let examples = match iface.get("defaultPrompt") {
        Some(Value::String(prompt)) => vec![prompt.clone()],
        other => texts_of(other),
    };
    let mcp: Vec<Value> = served.iter().map(|s| s.spec.declaration.clone()).collect();
    let bundled = mcp.iter().any(|server| server.get("entry").is_some());
    let tools: usize = served.iter().map(|s| s.tools.len()).sum();

    let mut app = Json::new();
    let mut put = |key: &str, value: Option<Value>| {
        if let Some(value) = value {
            app.insert(key.into(), value);
        }
    };
    put("id", manifest.get("name").cloned());
    put(
        "name",
        text_of(iface.get("displayName"))
            .map(Value::String)
            .or_else(|| manifest.get("name").cloned()),
    );
    put("version", manifest.get("version").cloned());
    put("api", Some(json!(MANIFEST_API)));
    put(
        "description",
        text_of(iface.get("shortDescription"))
            .map(Value::String)
            .or_else(|| manifest.get("description").cloned()),
    );
    put("author", author.map(Value::String));
    put("license", license.map(Value::String));
    put("categories", categories.map(|c| json!([c])));
    put("icon", icon);
    if bundled || !network.is_empty() {
        let mut environment = json!({ "kind": "process" });
        if !network.is_empty() {
            environment["network"] = json!(network);
        }
        put("environment", Some(environment));
    }
    put("mcp", (!mcp.is_empty()).then(|| Value::Array(mcp.clone())));
    put(
        "surfaces",
        (!surfaces.is_empty()).then(|| Value::Array(surfaces.clone())),
    );
    put("mentions", mentions.map(|tool| json!({ "tool": tool })));
    put("uses", opens_files.then(|| json!(["files.open"])));
    put(
        "permissions",
        (!permissions.is_empty()).then(|| json!(permissions)),
    );
    put(
        "capabilities",
        (!skills.is_empty()).then(|| json!({ "skills": skills })),
    );
    put("examples", (!examples.is_empty()).then(|| json!(examples)));
    let app = Value::Object(app);

    std::fs::write(&target, format!("{}\n", js::stringify_pretty(&app)))
        .map_err(|e| e.to_string())?;
    println!("wrote {} from {}", target.display(), plugin.file);
    println!(
        "  {}, {}, {}",
        count(surfaces.len(), "surface"),
        count(mcp.len(), "MCP server"),
        count(tools, "tool")
    );

    let problems = match parse_manifest(app.clone()) {
        Ok(parsed) => {
            let mut files = folder_files(dir)?;
            files.names.retain(|name| {
                !name
                    .split('/')
                    .any(|part| part.starts_with('.') || part == "node_modules")
            });
            package_problems(&parsed, &files)
        }
        Err(words) => words
            .strip_prefix("app.json: ")
            .unwrap_or(&words)
            .split("; ")
            .map(str::to_string)
            .collect(),
    };
    let mut code = ExitCode::SUCCESS;
    if !problems.is_empty() {
        code = ExitCode::FAILURE;
        println!("app.json needs these fixed before it links:");
        for problem in &problems {
            println!("  {problem}");
        }
    }
    let lines = notes.lines();
    if !lines.is_empty() {
        println!("not carried:");
        for line in &lines {
            println!("  {line}");
        }
    }
    let listing: Vec<String> = ["icon", "categories", "license", "payment"]
        .iter()
        .filter(|key| app.get(**key).is_none())
        .map(|key| format!("\"{key}\""))
        .collect();
    if !listing.is_empty() {
        println!("a Marketplace listing also needs {}", listing.join(", "));
    }
    Ok(code)
}
