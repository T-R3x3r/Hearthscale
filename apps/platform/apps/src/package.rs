//! An app's folder as a package: its files, the problems between its
//! manifest and those files, and the consent facts the person accepts.

use std::collections::BTreeSet;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use contract::app::{
    DeviceFilter, Manifest, ModelRequirement, Schemed, SurfaceDeclaration, ToolDeclaration,
    TriggerDeclaration,
};
use sha2::{Digest, Sha256};
use toolkit::ids::hex;
use toolkit::paths::{is_inside, resolve};

use crate::manifest::{CORE_TOOL_NAMES, agent_blocks, is_ui_resource, read_error};
use toolkit::js;

/// The files of one package: every path inside it with forward slashes,
/// and a reader for one file's bytes, so a check that needs names alone
/// reads nothing.
pub struct PackageFiles {
    dir: PathBuf,
    pub names: Vec<String>,
}

impl PackageFiles {
    pub fn read(&self, name: &str) -> Result<Vec<u8>, String> {
        let path = resolve(&self.dir.join(name));
        if !is_inside(&path, &self.dir) {
            return Err(format!("{name} is outside the package"));
        }
        fs::read(&path).map_err(|e| read_error(&e, &path))
    }

    fn has(&self, name: &str) -> bool {
        self.names.iter().any(|n| n == name)
    }
}

/// An app folder as package files.
pub fn folder_files(dir: &Path) -> Result<PackageFiles, String> {
    fn walk(root: &Path, at: &Path, names: &mut Vec<String>) -> Result<(), String> {
        let entries = fs::read_dir(at).map_err(|e| read_error(&e, at))?;
        for entry in entries {
            let entry = entry.map_err(|e| read_error(&e, at))?;
            let path = entry.path();
            let directory = entry.file_type().map_err(|e| read_error(&e, at))?.is_dir();
            if directory {
                walk(root, &path, names)?;
            } else {
                let relative = path.strip_prefix(root).unwrap_or(&path);
                let parts: Vec<String> = relative
                    .components()
                    .map(|c| c.as_os_str().to_string_lossy().into_owned())
                    .collect();
                names.push(parts.join("/"));
            }
        }
        Ok(())
    }
    let mut names = Vec::new();
    walk(dir, dir, &mut names)?;
    Ok(PackageFiles {
        dir: dir.to_path_buf(),
        names,
    })
}

/// Every `SKILL.md` under a folder, sorted by path.
fn skill_files(files: &PackageFiles, folder: &str) -> Vec<String> {
    let prefix = if folder.ends_with('/') {
        folder.to_string()
    } else {
        format!("{folder}/")
    };
    let mut found: Vec<String> = files
        .names
        .iter()
        .filter(|path| path.starts_with(&prefix) && path.ends_with("/SKILL.md"))
        .cloned()
        .collect();
    js::sort(&mut found);
    found
}

fn picture_names(icon: &Schemed) -> Vec<&str> {
    match icon {
        Schemed::One(one) => vec![one.0.as_str()],
        Schemed::PerScheme(pair) if pair.light == pair.dark => vec![pair.light.0.as_str()],
        Schemed::PerScheme(pair) => vec![pair.light.0.as_str(), pair.dark.0.as_str()],
    }
}

/// The problems between a manifest and the files beside it: a backend half
/// needs an environment, an environment needs a backend half or a view
/// whose hosts it names, and every file the manifest names exists.
pub fn package_problems(manifest: &Manifest, files: &PackageFiles) -> Vec<String> {
    let mut problems = Vec::new();
    let backend = files.has("backend.js");
    let surfaces = manifest.surfaces.as_deref().unwrap_or_default();
    let packaged_views: Vec<(&str, &str)> = surfaces
        .iter()
        .filter_map(|s| match s {
            SurfaceDeclaration::View(view) if !is_ui_resource(&view.entry) => {
                Some((view.id.as_str(), view.entry.as_str()))
            }
            _ => None,
        })
        .collect();
    let bundled: Vec<&str> = manifest
        .mcp
        .iter()
        .flatten()
        .filter_map(|server| match server {
            contract::app::McpServerDeclaration::Bundled(b) => Some(b.entry.as_str()),
            contract::app::McpServerDeclaration::Remote(_) => None,
        })
        .collect();
    let runs = backend
        || !packaged_views.is_empty()
        || !bundled.is_empty()
        || surfaces
            .iter()
            .any(|s| matches!(s, SurfaceDeclaration::Web(_)));
    if runs && manifest.environment.is_none() {
        problems.push("the package has backend.js, views, web surfaces or bundled MCP servers, so the manifest needs an \"environment\"".to_string());
    }
    let views = surfaces
        .iter()
        .any(|s| matches!(s, SurfaceDeclaration::View(_)));
    if !runs && !views && manifest.environment.is_some() {
        problems.push("the manifest declares an \"environment\" and the package has no backend.js, views, web surfaces or bundled MCP servers".to_string());
    }
    if !manifest.tools.as_deref().unwrap_or_default().is_empty() && !backend {
        problems.push(
            "the manifest declares \"tools\" and the package has no backend.js to implement them"
                .to_string(),
        );
    }
    if !manifest.triggers.as_deref().unwrap_or_default().is_empty() && !backend {
        problems.push(
            "the manifest declares \"triggers\" and the package has no backend.js to start"
                .to_string(),
        );
    }
    for (place, block) in agent_blocks(manifest) {
        for file in block.prompt.iter().flatten() {
            if !files.has(&file.0) {
                problems.push(format!(
                    "\"{place}.prompt\" names {}, which is not in the package",
                    file.0
                ));
            }
        }
        for folder in block.skills.iter().flatten() {
            if skill_files(files, &folder.0).is_empty() {
                problems.push(format!(
                    "\"{place}.skills\" names {}, which holds no SKILL.md",
                    folder.0
                ));
            }
        }
    }
    let offered_skills = manifest
        .capabilities
        .as_ref()
        .and_then(|c| c.skills.as_deref())
        .unwrap_or_default();
    for folder in offered_skills {
        if skill_files(files, &folder.0).is_empty() {
            problems.push(format!(
                "\"capabilities.skills\" names {}, which holds no SKILL.md",
                folder.0
            ));
        }
    }
    for (id, entry) in packaged_views {
        if !files.has(entry) {
            problems.push(format!(
                "surface \"{id}\" names {entry}, which is not in the package"
            ));
        }
    }
    for entry in bundled {
        if !files.has(entry) {
            problems.push(format!(
                "\"mcp\" names {entry}, which is not in the package"
            ));
        }
    }
    let mut icons: Vec<(String, &Schemed)> = Vec::new();
    if let Some(icon) = &manifest.icon {
        icons.push(("\"icon\"".to_string(), icon));
    }
    for surface in surfaces {
        if let Some(icon) = surface.icon() {
            icons.push((format!("surface \"{}\" icon", surface.id()), icon));
        }
    }
    for (place, icon) in icons {
        for name in picture_names(icon) {
            if !files.has(name) {
                problems.push(format!("{place} names {name}, which is not in the package"));
            }
        }
    }
    let cards = manifest
        .onboarding
        .as_ref()
        .map(|o| o.cards.as_slice())
        .unwrap_or_default();
    for card in cards {
        if let Some(image) = &card.image
            && !files.has(&image.0)
        {
            problems.push(format!(
                "the onboarding card \"{}\" names {}, which is not in the package",
                card.title, image.0
            ));
        }
    }
    problems
}

/// SHA-256 over the offered skill files, each as `path\0bytes`, sorted by
/// path, as lowercase hex.
fn skills_hash(files: &PackageFiles, folders: &[String]) -> Result<String, String> {
    let mut paths: Vec<String> = folders
        .iter()
        .flat_map(|folder| skill_files(files, folder))
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect();
    js::sort(&mut paths);
    let mut hash = Sha256::new();
    for path in &paths {
        hash.update(path.as_bytes());
        hash.update([0]);
        hash.update(files.read(path)?);
    }
    Ok(hex(&hash.finalize()))
}

/// The flags of a model requirement, comma-separated, present only when
/// set.
fn model_fact(model: &ModelRequirement) -> String {
    let mut flags = Vec::new();
    if model.tools == Some(true) {
        flags.push("tools");
    }
    if model.vision == Some(true) {
        flags.push("vision");
    }
    let kind = model.kind.as_str();
    if flags.is_empty() {
        format!("model:{kind}")
    } else {
        format!("model:{kind}:{}", flags.join(","))
    }
}

/// The consent fact of a tool an app declares: its name and its flags.
/// With it accepted, the tool runs at every level when the app's own
/// screens call it on a click.
pub fn tool_fact(tool: &ToolDeclaration) -> String {
    let mut flags = Vec::new();
    if tool.mutating {
        flags.push("mutating");
    }
    if tool.outbound {
        flags.push("outbound");
    }
    if flags.is_empty() {
        format!("tool:{}", tool.name)
    } else {
        format!("tool:{}:{}", tool.name, flags.join(","))
    }
}

/// The consent facts the manifest states by itself, sorted. Offered skills
/// are the bare fact `capability:skills`, which `consent_facts` names by
/// the hash of the package's skill files.
pub fn declared_facts(manifest: &Manifest) -> Vec<String> {
    let mut facts = Vec::new();
    if let Some(environment) = &manifest.environment {
        facts.push(format!("environment:{}", environment.kind.as_str()));
        for host in environment.network.iter().flatten() {
            facts.push(format!("network:{}", host.0));
        }
        for port in environment.listen.iter().flatten() {
            facts.push(format!("listen:{}", port.0));
        }
        if environment.lifetime.is_some() {
            facts.push("lifetime:service".to_string());
        }
    }
    for uses in manifest.uses.iter().flatten() {
        facts.push(format!("uses:{}", uses.as_str()));
    }
    for (place, block) in agent_blocks(manifest) {
        let prefix = match place.strip_prefix("agents.") {
            Some(name) => format!("agent:{name}:"),
            None => String::new(),
        };
        facts.push(format!("{prefix}{}", model_fact(&block.model)));
        for root in block.roots.iter().flatten() {
            facts.push(format!("{prefix}root:{}", root.as_str()));
        }
        for name in block.tools.iter().flatten() {
            if CORE_TOOL_NAMES.contains(&name.as_str()) {
                facts.push(format!("{prefix}tool:core:{name}"));
            }
        }
    }
    for (kind, need) in manifest.models.iter().flatten() {
        let flags: Vec<&str> = need
            .required
            .then_some("required")
            .into_iter()
            .chain(need.tasks.iter().flatten().map(String::as_str))
            .collect();
        if flags.is_empty() {
            facts.push(format!("models:{}", kind.as_str()));
        } else {
            facts.push(format!("models:{}:{}", kind.as_str(), flags.join(",")));
        }
    }
    for tool in manifest.tools.iter().flatten() {
        facts.push(tool_fact(tool));
    }
    if let Some(capabilities) = &manifest.capabilities {
        for name in capabilities.tools.iter().flatten() {
            facts.push(format!("capability:tool:{name}"));
        }
        if !capabilities
            .skills
            .as_deref()
            .unwrap_or_default()
            .is_empty()
        {
            facts.push("capability:skills".to_string());
        }
        for event in capabilities.events.iter().flatten() {
            facts.push(format!("capability:event:{}", event.name));
        }
    }
    for id in manifest.recommends.iter().flatten() {
        facts.push(format!("recommends:{id}"));
    }
    for format in manifest.formats.iter().flatten() {
        for extension in &format.extensions {
            facts.push(format!("format:{extension}"));
        }
    }
    for ask in manifest.asks.iter().flatten() {
        facts.push(format!("ask:{}", ask.kind));
    }
    for trigger in manifest.triggers.iter().flatten() {
        facts.push(trigger_fact(trigger));
    }
    for permission in manifest.permissions.iter().flatten() {
        facts.push(permission.fact());
    }
    for server in manifest.mcp.iter().flatten() {
        if let contract::app::McpServerDeclaration::Remote(remote) = server {
            facts.push(format!("mcp:{}", remote.url));
            if let Some(oauth) = &remote.oauth {
                let endpoints = &oauth.endpoints;
                for endpoint in [&endpoints.authorization, &endpoints.device]
                    .into_iter()
                    .flatten()
                    .chain([&endpoints.token])
                {
                    facts.push(format!("mcp-sign-in:{endpoint}"));
                }
            }
        }
    }
    if let Some(mentions) = &manifest.mentions {
        facts.push(format!("mentions:{}", mentions.tool));
    }
    for need in manifest.accounts.iter().flatten() {
        facts.push(format!("account:{}", need.provider));
    }
    for provider in manifest.providers.iter().flatten() {
        let id = &provider.id;
        facts.push(format!("provider:{id}"));
        for host in &provider.hosts {
            facts.push(format!("provider-host:{id}:{}", host.0));
        }
        if let Some(oauth) = &provider.oauth {
            for endpoint in [
                Some(&oauth.authorization),
                Some(&oauth.token),
                oauth.revocation.as_ref(),
                Some(&oauth.userinfo),
            ]
            .into_iter()
            .flatten()
            {
                facts.push(format!("provider-sign-in:{id}:{endpoint}"));
            }
        }
    }
    js::sort(&mut facts);
    facts
}

/// The consent fact of one trigger: its kind, and what it hears, each
/// list comma-separated in the manifest's order.
fn trigger_fact(trigger: &TriggerDeclaration) -> String {
    let joined = |words: Vec<&str>| words.join(",");
    match trigger {
        TriggerDeclaration::Hotkey {
            keys, hold, armed, ..
        } => format!(
            "trigger:hotkey:{}{}{}",
            keys.as_deref().unwrap_or("-"),
            if *hold == Some(true) { ":hold" } else { "" },
            if *armed == Some(false) { ":armed" } else { "" }
        ),
        TriggerDeclaration::Tray { title, .. } => format!("trigger:tray:{title}"),
        TriggerDeclaration::Inbound { .. } => "trigger:inbound".to_string(),
        TriggerDeclaration::Time { .. } => "trigger:time".to_string(),
        TriggerDeclaration::Folder { .. } => "trigger:folder".to_string(),
        TriggerDeclaration::DeviceInUse { devices, .. } => format!(
            "trigger:device-in-use:{}",
            joined(devices.iter().map(|d| d.as_str()).collect())
        ),
        TriggerDeclaration::Program {
            programs, events, ..
        } => format!(
            "trigger:program:{}:{}",
            joined(events.iter().map(|e| e.as_str()).collect()),
            match programs {
                Some(programs) => joined(programs.iter().map(|p| p.0.as_str()).collect()),
                None => "*".to_string(),
            }
        ),
        TriggerDeclaration::Device { filters, .. } => format!(
            "trigger:device:{}",
            filters
                .iter()
                .map(DeviceFilter::words)
                .collect::<Vec<_>>()
                .join(",")
        ),
        TriggerDeclaration::System { events, .. } => format!(
            "trigger:system:{}",
            joined(events.iter().map(|e| e.as_str()).collect())
        ),
        TriggerDeclaration::Event { app, event, .. } => format!("trigger:event:{app}:{event}"),
    }
}

/// The consent facts: the strings the store words for the person and the
/// installer compares byte for byte with the listing, `<kind>:<value>`
/// with flags comma-separated and present only when set, sorted. A subset
/// change in facts applies at once; an addition needs the person's review.
pub fn consent_facts(manifest: &Manifest, files: &PackageFiles) -> Result<Vec<String>, String> {
    let facts = declared_facts(manifest);
    let skills: Vec<String> = manifest
        .capabilities
        .as_ref()
        .and_then(|c| c.skills.as_deref())
        .unwrap_or_default()
        .iter()
        .map(|folder| folder.0.clone())
        .collect();
    if skills.is_empty() {
        return Ok(facts);
    }
    let offered = format!("capability:skills:{}", skills_hash(files, &skills)?);
    let mut facts: Vec<String> = facts
        .into_iter()
        .map(|fact| {
            if fact == "capability:skills" {
                offered.clone()
            } else {
                fact
            }
        })
        .collect();
    js::sort(&mut facts);
    Ok(facts)
}

/// The files whose change is an update, against the ones whose change only
/// moves the revision. The code a manifest names beside them, its packaged
/// view surfaces and bundled MCP servers, counts as code too.
const CODE_FILES: [&str; 4] = ["app.json", "backend.js", "icon.svg", "icon.png"];
const CODE_FOLDERS: [&str; 2] = ["views", "assets"];
const TEXT_FOLDERS: [&str; 2] = ["prompt", "skills"];

/// The top-level files and folders of the code a manifest names: the
/// documents of its packaged view surfaces and the entries of its bundled
/// MCP servers.
pub fn named_code(manifest: &Manifest) -> Vec<String> {
    let mut entries: Vec<&str> = manifest
        .surfaces
        .iter()
        .flatten()
        .filter_map(|s| match s {
            SurfaceDeclaration::View(view) if !view.entry.starts_with("ui://") => {
                Some(view.entry.as_str())
            }
            _ => None,
        })
        .collect();
    entries.extend(
        manifest
            .mcp
            .iter()
            .flatten()
            .filter_map(|server| match server {
                contract::app::McpServerDeclaration::Bundled(b) => Some(b.entry.as_str()),
                contract::app::McpServerDeclaration::Remote(_) => None,
            }),
    );
    let mut named: Vec<String> = entries
        .iter()
        .map(|entry| entry.split('/').next().unwrap_or_default().to_string())
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect();
    js::sort(&mut named);
    named
}

/// What a folder held at a scan, over its code and over its text: the
/// sizes and modification times of the files each holds.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Signature {
    pub code: String,
    pub text: String,
}

fn stamp(hash: &mut Sha256, name: &str, info: &fs::Metadata) {
    let modified = info
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map_or(0, |d| d.as_nanos());
    hash.update(format!("{name}:{}:{modified}\n", info.len()).as_bytes());
}

fn stamp_folder(hash: &mut Sha256, root: &Path, at: &Path) {
    let Ok(entries) = fs::read_dir(at) else {
        return;
    };
    let mut entries: Vec<fs::DirEntry> = entries.flatten().collect();
    entries.sort_by_key(|e| e.file_name());
    for entry in entries {
        let path = entry.path();
        if entry.file_type().is_ok_and(|t| t.is_dir()) {
            stamp_folder(hash, root, &path);
        } else if let Ok(info) = fs::metadata(&path) {
            let name = path.strip_prefix(root).unwrap_or(&path).to_string_lossy();
            stamp(hash, &name, &info);
        }
    }
}

/// The two signatures of a folder; none when the folder is gone.
pub fn folder_signatures(dir: &Path, named: &[String]) -> io::Result<Signature> {
    fs::metadata(dir)?;
    let mut code = Sha256::new();
    let mut text = Sha256::new();
    for name in CODE_FILES {
        if let Ok(info) = fs::metadata(dir.join(name)) {
            stamp(&mut code, name, &info);
        }
    }
    for folder in CODE_FOLDERS {
        stamp_folder(&mut code, dir, &dir.join(folder));
    }
    for name in named {
        match fs::metadata(dir.join(name)) {
            Ok(info) if info.is_dir() => stamp_folder(&mut code, dir, &dir.join(name)),
            Ok(info) => stamp(&mut code, name, &info),
            Err(_) => {}
        }
    }
    for folder in TEXT_FOLDERS {
        stamp_folder(&mut text, dir, &dir.join(folder));
    }
    Ok(Signature {
        code: hex(&code.finalize()),
        text: hex(&text.finalize()),
    })
}
