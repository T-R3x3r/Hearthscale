//! The capability catalogue: every tool and event an enabled app offers to
//! other apps, every connector's tools attached or not, and the tools the
//! Marketplace lists for packages that are not installed, each with its
//! availability, its attachment to the calling app and its pin,
//! discoverable before any consent. A listing that is not installed and an
//! app whose enable card is unanswered carry a summary and no schema. An
//! event is found by a search, with the trigger an app declares to hear
//! it; no listing names it and no call runs it.
//! Discovery never invokes tool code. The catalogue is read fresh on every
//! question, so an app installed, a connector reconnected or a listing
//! refreshed is in the next answer.
//!
//! The model sees a tool as `<source>_<name>`; the wire name of an app's
//! tool is `app:<id>/<name>`, also for one its MCP servers serve, and a
//! connector's `connector:<id>/<tool>`. A tool the app does not offer,
//! declared or served by its MCP servers, and a tool shown only to the
//! app's own screens, stay out of every listing and search another app's
//! agent reads; the app's own agent reads the tools of its MCP servers
//! there, and names its declared ones in its manifest. The one lookup by
//! name finds them all, for the app's screens to call.

use std::sync::Arc;

use contract::app::{AppState, ToolDeclaration, ToolVisibility};
use contract::catalogue::MarketEntry;
use contract::harness::{CapabilityEntry, CapabilityKind, CapabilityState};
use ports::capabilities::{Callable, CapabilityIndex, Search};
use ports::tools::RemoteTool;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use toolkit::ids::hex;
use toolkit::js;
use toolkit::schema_text::{arguments_of, declaration_of, sample_arguments, signature_of, type_of};

use crate::catalogue::Catalogue;
use crate::market::Market;
use crate::mcp::Mcp;
use crate::stem::{SearchRow, rank, rank_message};

/// The most words one search or listing line carries of a description.
const LINE_CHARS: usize = 60;
/// A summary of an unenabled app's tool is clipped to this.
const SUMMARY_CHARS: usize = 200;
/// An enabled capability's description is clipped to this.
const DESCRIPTION_CHARS: usize = 400;
const SEARCH_DEFAULT: f64 = 5.0;
const SEARCH_MAX: f64 = 25.0;
/// The listing's share of the window, and its ceilings: one for the lines,
/// a smaller one under which every callable schema is held whole.
const LISTING_SHARE: f64 = 0.05;
const LISTING_MAX_TOKENS: u64 = 4_000;
const SCHEMAS_MAX_TOKENS: u64 = 1_500;

fn tokens_of(text: &str) -> u64 {
    (js::length(text) as u64).div_ceil(4)
}

/// The pin of a declared tool: its name, description, schemas and flags.
fn pin_of(tool: &ToolDeclaration) -> String {
    let declared = json!({
        "name": tool.name,
        "description": tool.description,
        "input": tool.input,
        "output": tool.output,
        "mutating": tool.mutating,
        "outbound": tool.outbound,
    });
    hex(&Sha256::digest(js::stringify(&declared).as_bytes()))
}

/// A text's first sentence, on one line.
fn sentence_of(text: &str) -> String {
    let flat = text
        .split(js::is_space)
        .filter(|w| !w.is_empty())
        .collect::<Vec<_>>()
        .join(" ");
    let chars: Vec<char> = flat.chars().collect();
    chars
        .iter()
        .enumerate()
        .find(|(i, c)| matches!(c, '.' | '!' | '?') && chars.get(i + 1).is_none_or(|n| *n == ' '))
        .map_or(flat.clone(), |(i, _)| chars[..=i].iter().collect())
}

fn first_sentence(text: &str) -> String {
    let sentence = sentence_of(text);
    if js::length(&sentence) > LINE_CHARS {
        format!("{}…", js::slice(&sentence, 0, LINE_CHARS - 1))
    } else {
        sentence
    }
}

/// Whether an agent may see an entry.
fn for_model(entry: &CapabilityEntry) -> bool {
    entry
        .visibility
        .as_ref()
        .is_none_or(|v| v.contains(&contract::app::ToolVisibility::Model))
}

/// Whether the calling app can call an entry now.
fn is_callable(entry: &CapabilityEntry) -> bool {
    entry.kind == CapabilityKind::Tool
        && entry.state == CapabilityState::Available
        && entry.attached
        && entry.parameters.is_some()
        && entry.pin.is_some()
}

/// What the search scores an entry by.
fn search_row(entry: &CapabilityEntry) -> SearchRow {
    SearchRow {
        name: entry.name.clone(),
        source: entry.source_name.clone(),
        description: entry.description.clone(),
        parameters: entry
            .parameters
            .as_ref()
            .and_then(|p| p.get("properties"))
            .and_then(Value::as_object)
            .map(|p| {
                js::ordered(p.iter().map(|(k, v)| (k.clone(), v)))
                    .into_iter()
                    .map(|(k, _)| k)
                    .collect()
            })
            .unwrap_or_default(),
    }
}

/// A callable tool as one line of words: its name, the first sentence of
/// its description and its arguments, never written as a call.
fn named_line(entry: &CapabilityEntry) -> String {
    let sentence = sentence_of(&entry.description);
    let end = if sentence.ends_with(['.', '!', '?']) {
        ""
    } else {
        "."
    };
    format!(
        "- {}: {sentence}{end} It takes {}.",
        entry.name,
        arguments_of(entry.parameters.as_ref())
    )
}

/// One call of a tool in words: its name and its arguments.
fn example_call(entry: &CapabilityEntry) -> String {
    format!(
        "For example, call the tool {} with the arguments {}.",
        entry.name,
        js::stringify(&Value::Object(sample_arguments(entry.parameters.as_ref())))
    )
}

/// The catalogue of capabilities: the installed apps, the MCP side, and
/// the Marketplace's listings.
pub struct Capabilities {
    pub catalogue: Arc<Catalogue>,
    pub mcp: Arc<dyn Mcp>,
    pub market: Arc<Market>,
}

impl Capabilities {
    /// Every entry, seen from the calling app, with the tools only an
    /// app's own screens reach through the catalogue: the ones it does not
    /// offer, declared or served by its MCP servers, unless only agents
    /// may call them, and the ones its MCP servers show only to them.
    fn all(&self, caller: &str) -> Vec<CapabilityEntry> {
        let mut out = Vec::new();
        let records = self.catalogue.records();
        for record in &records {
            let manifest = &record.manifest;
            let enabled = record.state == AppState::Enabled;
            let attached = self.catalogue.reaches(&record.id, caller);
            let state = |available: bool| match (enabled, available) {
                (false, _) => CapabilityState::Unenabled,
                (true, true) => CapabilityState::Available,
                (true, false) => CapabilityState::Unavailable,
            };
            let entry_of = |tool: &ToolDeclaration, attached: bool| {
                let clip = if enabled {
                    DESCRIPTION_CHARS
                } else {
                    SUMMARY_CHARS
                };
                CapabilityEntry {
                    id: format!("app:{}/{}", record.id, tool.name),
                    name: format!("{}_{}", record.id, tool.name),
                    kind: CapabilityKind::Tool,
                    source: record.id.clone(),
                    source_name: manifest.name.clone(),
                    title: tool.title.clone(),
                    icon: tool.icon,
                    description: js::slice(&tool.description, 0, clip),
                    parameters: enabled.then(|| tool.input.clone()),
                    output: tool.output.clone().filter(|_| enabled),
                    pin: enabled.then(|| pin_of(tool)),
                    mutating: tool.mutating,
                    outbound: tool.outbound,
                    state: state(record.available),
                    reason: record.reason.clone().filter(|_| !record.available),
                    attached,
                    visibility: None,
                }
            };
            let capabilities = manifest.capabilities.as_ref();
            let offered: Vec<&String> = capabilities
                .and_then(|c| c.tools.as_ref())
                .into_iter()
                .flatten()
                .collect();
            for name in &offered {
                let Some(tool) = manifest.tools.iter().flatten().find(|t| &&t.name == name) else {
                    continue;
                };
                out.push(CapabilityEntry {
                    visibility: tool.visibility.clone(),
                    ..entry_of(tool, attached)
                });
            }
            // A tool the app does not offer reaches its own views alone
            // through the catalogue: no other app's agent sees it or
            // attaches to it. One only a person's press starts stays so
            // for the app itself, and no other app is shown it.
            for tool in manifest.tools.iter().flatten() {
                if offered.contains(&&tool.name) {
                    continue;
                }
                let shown = tool.visibility.as_ref();
                if shown.is_none_or(|v| v.contains(&ToolVisibility::App)) {
                    out.push(CapabilityEntry {
                        visibility: Some(vec![ToolVisibility::App]),
                        ..entry_of(tool, true)
                    });
                } else if record.id == caller
                    && shown.is_some_and(|v| v.contains(&ToolVisibility::Person))
                {
                    out.push(CapabilityEntry {
                        visibility: Some(vec![ToolVisibility::Person]),
                        ..entry_of(tool, true)
                    });
                }
            }
            let shown = if enabled {
                CapabilityState::Available
            } else {
                CapabilityState::Unenabled
            };
            for folder in capabilities
                .and_then(|c| c.skills.as_ref())
                .into_iter()
                .flatten()
            {
                out.push(CapabilityEntry {
                    id: format!("app:{}/skills:{}", record.id, folder.0),
                    name: format!("{}_skills", record.id),
                    kind: CapabilityKind::Skills,
                    source: record.id.clone(),
                    source_name: manifest.name.clone(),
                    title: "Skills".into(),
                    icon: None,
                    description: format!(
                        "Skills {} offers as text, from its folder {}.",
                        manifest.name, folder.0
                    ),
                    parameters: None,
                    output: None,
                    pin: None,
                    mutating: false,
                    outbound: false,
                    state: shown,
                    reason: None,
                    attached,
                    visibility: None,
                });
            }
            for event in capabilities
                .and_then(|c| c.events.as_ref())
                .into_iter()
                .flatten()
            {
                out.push(CapabilityEntry {
                    id: format!("app:{}/events:{}", record.id, event.name),
                    name: format!("{}_{}", record.id, event.name),
                    kind: CapabilityKind::Event,
                    source: record.id.clone(),
                    source_name: manifest.name.clone(),
                    title: event.name.clone(),
                    icon: None,
                    description: event.description.clone(),
                    parameters: enabled.then(|| event.data.clone()),
                    output: None,
                    pin: None,
                    mutating: false,
                    outbound: false,
                    state: shown,
                    reason: None,
                    attached: true,
                    visibility: None,
                });
            }
            // The tools the app's own MCP servers serve, beside the ones
            // its backend declares, which keep their names: the app's own
            // agent reaches each one, and another app's agent only one the
            // app offers; one it does not offer reaches its own views
            // alone, as a declared tool does.
            for entry in self.mcp.server_entries(&record.id) {
                let served = &entry.id[entry.id.find('/').map_or(0, |i| i + 1)..];
                if record.id == caller || offered.iter().any(|name| name.as_str() == served) {
                    out.push(CapabilityEntry { attached, ..entry });
                } else if entry
                    .visibility
                    .as_ref()
                    .is_none_or(|v| v.contains(&ToolVisibility::App))
                {
                    out.push(CapabilityEntry {
                        visibility: Some(vec![ToolVisibility::App]),
                        ..entry
                    });
                }
            }
        }
        out.extend(self.mcp.connector_entries(caller));
        for entry in self.market.entries() {
            let MarketEntry::Package(package) = &entry else {
                continue;
            };
            let entry = &package.artifact;
            if records.iter().any(|r| r.id == entry.id) {
                continue;
            }
            for tool in package.capabilities.iter().flat_map(|c| &c.tools) {
                out.push(CapabilityEntry {
                    id: format!("app:{}/{}", entry.id, tool.name),
                    name: format!("{}_{}", entry.id, tool.name),
                    kind: CapabilityKind::Tool,
                    source: entry.id.clone(),
                    source_name: entry.name.clone(),
                    title: tool.title.clone(),
                    icon: None,
                    description: js::slice(&tool.summary, 0, SUMMARY_CHARS),
                    parameters: None,
                    output: None,
                    pin: None,
                    mutating: tool.mutating,
                    outbound: tool.outbound,
                    state: CapabilityState::Listed,
                    reason: None,
                    attached: false,
                    visibility: None,
                });
            }
        }
        out
    }

    /// Every entry an agent of the calling app may see.
    pub fn entries_for(&self, caller: &str) -> Vec<CapabilityEntry> {
        self.all(caller).into_iter().filter(for_model).collect()
    }

    /// The tool an entry runs as, or the refusal in words: a tool an app
    /// declares runs in its backend, any other on the MCP side.
    pub fn tool_of(&self, entry: &CapabilityEntry) -> Result<RemoteTool, String> {
        if entry.id.starts_with("connector:") {
            return self.mcp.tool_of(entry);
        }
        self.catalogue
            .tool_of(entry)
            .or_else(|refusal| self.mcp.tool_of(entry).map_err(|_| refusal))
    }

    /// An app's name, for the words a model reads.
    fn name_of(&self, app: &str) -> String {
        self.catalogue
            .manifest(app)
            .map_or_else(|| app.to_string(), |m| m.name)
    }

    /// The status words a line carries beyond its description.
    fn status(entry: &CapabilityEntry, caller_name: &str) -> String {
        match entry.state {
            CapabilityState::Listed => " (not installed: suggested)".into(),
            CapabilityState::Unenabled => " (not enabled)".into(),
            CapabilityState::Pending => " (waiting for the person to accept it)".into(),
            CapabilityState::Unavailable => match &entry.reason {
                Some(reason) => format!(" (unavailable: {reason})"),
                None => " (unavailable)".into(),
            },
            CapabilityState::Available if !entry.attached => {
                format!(" (not attached to {caller_name})")
            }
            CapabilityState::Available => String::new(),
        }
    }

    fn line(entry: &CapabilityEntry, caller_name: &str) -> String {
        let output = entry
            .output
            .as_ref()
            .map(|o| format!(" → {}", type_of(o)))
            .unwrap_or_default();
        format!(
            "{}{output}: {}{}",
            signature_of(&entry.name, entry.parameters.as_ref()),
            first_sentence(&entry.description),
            Capabilities::status(entry, caller_name)
        )
    }

    /// An event an app offers, in words: what it means, the type of its
    /// data, and the trigger an app's manifest declares to hear it.
    fn event_definition(entry: &CapabilityEntry) -> String {
        let event = &entry.title;
        let data = entry
            .parameters
            .as_ref()
            .map(|p| format!(" Its data: {}.", type_of(p)))
            .unwrap_or_default();
        let state = match entry.state {
            CapabilityState::Unenabled => " (not enabled)",
            _ => "",
        };
        format!(
            "The event {event} of {}{state}: {}{data} An app receives it by declaring the trigger {} in the app manifest.",
            entry.source_name,
            sentence_of(&entry.description),
            js::stringify(&json!({
                "kind": "event",
                "name": event,
                "app": entry.source,
                "event": event,
            }))
        )
    }

    /// An entry's whole definition, with its status; one known only by its
    /// summary is its line.
    fn definition(entry: &CapabilityEntry, caller_name: &str) -> String {
        if entry.kind == CapabilityKind::Event {
            return Capabilities::event_definition(entry);
        }
        let Some(parameters) = &entry.parameters else {
            return Capabilities::line(entry, caller_name);
        };
        let status = Capabilities::status(entry, caller_name);
        let status = js::trim(&status);
        let mut lines = vec![declaration_of(
            &entry.name,
            &entry.description,
            parameters,
            entry.output.as_ref(),
        )];
        if !status.is_empty() {
            let inner = js::slice(status, 1, js::length(status) - 1);
            lines.push(format!("// {inner}"));
        }
        lines.join("\n")
    }

    /// The sources of the catalogue, for a search that matched nothing.
    fn sources(entries: &[CapabilityEntry]) -> String {
        let mut by_source: Vec<(String, usize)> = Vec::new();
        for e in entries {
            match by_source.iter_mut().find(|(s, _)| *s == e.source) {
                Some((_, n)) => *n += 1,
                None => by_source.push((e.source.clone(), 1)),
            }
        }
        if by_source.is_empty() {
            return "No tools are available through the bridge.".into();
        }
        format!(
            "No tool matched. The sources are: {}.",
            by_source
                .iter()
                .map(|(s, n)| format!("{s} ({n})"))
                .collect::<Vec<_>>()
                .join(", ")
        )
    }

    fn purpose_of(&self, source: &str, rows: &[&CapabilityEntry]) -> String {
        if let Some(manifest) = self.catalogue.manifest(source) {
            return manifest.description;
        }
        if let Some(listed) = self
            .market
            .entries()
            .into_iter()
            .find(|e| e.artifact().id == source)
        {
            return listed.artifact().description.clone();
        }
        rows.first()
            .map_or_else(|| source.to_string(), |r| r.description.clone())
    }
}

impl CapabilityIndex for Capabilities {
    fn resolve(&self, caller: &str, name: &str) -> Option<CapabilityEntry> {
        let tools: Vec<CapabilityEntry> = self
            .all(caller)
            .into_iter()
            .filter(|e| e.kind == CapabilityKind::Tool)
            .collect();
        let served = |e: &CapabilityEntry| {
            format!(
                "{}_{}",
                e.source,
                &e.id[e.id.find('/').map_or(0, |i| i + 1)..]
            )
        };
        tools
            .iter()
            .find(|e| e.name == name)
            .or_else(|| tools.iter().find(|e| served(e) == name))
            .cloned()
    }

    fn listing(&self, caller: &str, window: u64) -> String {
        let entries: Vec<CapabilityEntry> = self
            .entries_for(caller)
            .into_iter()
            .filter(|e| e.kind == CapabilityKind::Tool)
            .collect();
        if entries.is_empty() {
            return String::new();
        }
        let caller_name = self.name_of(caller);
        let share = (window as f64 * LISTING_SHARE).floor() as u64;
        let budget = share.min(LISTING_MAX_TOKENS);
        let schema_budget = share.min(SCHEMAS_MAX_TOKENS);
        let callable: Vec<&CapabilityEntry> = entries.iter().filter(|e| is_callable(e)).collect();
        let example = example_call(callable.first().copied().unwrap_or(&entries[0]));
        let definitions = callable
            .iter()
            .map(|e| Capabilities::definition(e, &caller_name))
            .collect::<Vec<_>>()
            .join("\n\n");
        if !callable.is_empty() && tokens_of(&definitions) <= schema_budget {
            let others: Vec<&CapabilityEntry> =
                entries.iter().filter(|e| !is_callable(e)).collect();
            let mut lines = vec![
                format!("Tools you call with tool_call. {example}"),
                definitions,
            ];
            if !others.is_empty() {
                lines.push("Other tools, not ready to call:".into());
                lines.extend(
                    others
                        .iter()
                        .map(|e| format!("- {}", Capabilities::line(e, &caller_name))),
                );
            }
            return lines.join("\n");
        }
        let head = format!(
            "Tools you can find and call through the bridge: tool_search answers each one's whole definition, and tool_call calls it. {example}"
        );
        let mut by_source: Vec<(String, Vec<&CapabilityEntry>)> = Vec::new();
        for e in &entries {
            match by_source.iter_mut().find(|(s, _)| *s == e.source) {
                Some((_, rows)) => rows.push(e),
                None => by_source.push((e.source.clone(), vec![e])),
            }
        }
        let full: Vec<String> = by_source
            .iter()
            .flat_map(|(source, rows)| {
                std::iter::once(format!("{source}:")).chain(
                    rows.iter()
                        .map(|e| format!("- {}", Capabilities::line(e, &caller_name))),
                )
            })
            .collect();
        let names: Vec<String> = by_source
            .iter()
            .map(|(source, rows)| {
                let listed = rows
                    .iter()
                    .map(|e| {
                        let mark = if Capabilities::status(e, &caller_name).is_empty() {
                            ""
                        } else {
                            "*"
                        };
                        format!("{}{mark}", e.name)
                    })
                    .collect::<Vec<_>>()
                    .join(", ");
                format!("{source}: {listed}")
            })
            .collect();
        let counts: Vec<String> = by_source
            .iter()
            .map(|(source, rows)| {
                format!(
                    "{source} ({} tools): {}",
                    rows.len(),
                    first_sentence(&self.purpose_of(source, rows))
                )
            })
            .collect();
        for shape in [&full, &names, &counts] {
            let mut lines = vec![head.clone()];
            lines.extend(shape.iter().cloned());
            let text = lines.join("\n");
            if tokens_of(&text) <= budget {
                return text;
            }
        }
        let mut lines = vec![head];
        lines.extend(counts);
        lines.join("\n")
    }

    fn loaded(&self, caller: &str) -> Vec<CapabilityEntry> {
        self.entries_for(caller)
            .into_iter()
            .filter(|e| {
                is_callable(e)
                    && e.id.starts_with("connector:")
                    && self.mcp.connector_loaded(caller, &e.source)
            })
            .collect()
    }

    fn callable(&self, caller: &str) -> Vec<Callable> {
        self.entries_for(caller)
            .into_iter()
            .filter(is_callable)
            .map(|e| Callable {
                signature: signature_of(&e.name, e.parameters.as_ref()),
                connector: e.id.starts_with("connector:"),
                name: e.name,
                source: e.source,
                source_name: e.source_name,
            })
            .collect()
    }

    fn named(&self, caller: &str, apps: &[String], ceiling: u64) -> Option<String> {
        let callable: Vec<CapabilityEntry> = self
            .entries_for(caller)
            .into_iter()
            .filter(|e| is_callable(e) && !e.id.starts_with("connector:"))
            .collect();
        let by_app: Vec<Vec<&CapabilityEntry>> = apps
            .iter()
            .map(|app| callable.iter().filter(|e| &e.source == app).collect())
            .filter(|rows: &Vec<&CapabilityEntry>| !rows.is_empty())
            .collect();
        if by_app.is_empty() {
            return None;
        }
        // Each app's first tool, then each app's second, and so on, so
        // every app keeps its first tools under the ceiling.
        let mut shown = vec![0; by_app.len()];
        let mut spent = 0;
        let deepest = by_app.iter().map(Vec::len).max().unwrap_or(0);
        'rounds: for rank in 0..deepest {
            for (at, rows) in by_app.iter().enumerate() {
                let Some(entry) = rows.get(rank) else {
                    continue;
                };
                let head = if rank == 0 {
                    tokens_of(&entry.source_name) + 1
                } else {
                    0
                };
                let cost = tokens_of(&named_line(entry)) + head;
                if spent + cost > ceiling {
                    break 'rounds;
                }
                spent += cost;
                shown[at] = rank + 1;
            }
        }
        let mut lines: Vec<String> = Vec::new();
        let mut rest: Vec<&str> = Vec::new();
        for (rows, &count) in by_app.iter().zip(&shown) {
            if count > 0 {
                lines.push(format!("{}:", rows[0].source_name));
                lines.extend(rows[..count].iter().map(|e| named_line(e)));
            }
            rest.extend(rows[count..].iter().map(|e| e.name.as_str()));
        }
        if !rest.is_empty() {
            lines.push(format!(
                "More of their tools, which tool_search describes: {}",
                rest.join(", ")
            ));
        }
        Some(lines.join("\n"))
    }

    /// The whole definition of each match of every query, five by default:
    /// a tool, or an event an app offers with the trigger that hears it; a
    /// match from a package that is not installed is its summary. When the
    /// best match of a query is in such a package, the answer says the
    /// person can install it, and names the package to suggest.
    fn search(&self, caller: &str, queries: &[String], limit: Option<f64>) -> Search {
        let entries: Vec<CapabilityEntry> = self
            .entries_for(caller)
            .into_iter()
            .filter(|e| matches!(e.kind, CapabilityKind::Tool | CapabilityKind::Event))
            .collect();
        let cap = limit.unwrap_or(SEARCH_DEFAULT).clamp(1.0, SEARCH_MAX) as usize;
        let rows: Vec<SearchRow> = entries.iter().map(search_row).collect();
        let mut hits: Vec<usize> = Vec::new();
        let mut packages: Vec<(String, String)> = Vec::new();
        for query in queries {
            let ranked = rank(&rows, query, cap);
            for &i in &ranked {
                if !hits.iter().any(|h| entries[*h].name == entries[i].name) {
                    hits.push(i);
                }
            }
            if let Some(&best) = ranked.first() {
                let best = &entries[best];
                if best.state == CapabilityState::Listed
                    && !packages.iter().any(|(id, _)| *id == best.source)
                {
                    packages.push((best.source.clone(), best.source_name.clone()));
                }
            }
        }
        if hits.is_empty() {
            return Search {
                text: Capabilities::sources(&entries),
                found: Vec::new(),
                suggest: Vec::new(),
            };
        }
        let caller_name = self.name_of(caller);
        let matches: Vec<&CapabilityEntry> = hits.iter().take(cap).map(|&i| &entries[i]).collect();
        let lines = matches
            .iter()
            .map(|e| Capabilities::definition(e, &caller_name))
            .collect::<Vec<_>>()
            .join("\n\n");
        let found = matches
            .iter()
            .filter(|e| is_callable(e))
            .map(|e| e.name.clone())
            .collect();
        if packages.is_empty() {
            return Search {
                text: lines,
                found,
                suggest: Vec::new(),
            };
        }
        let names = packages
            .iter()
            .map(|(_, name)| name.clone())
            .collect::<Vec<_>>()
            .join(", ");
        let (verb, pronoun) = if packages.len() == 1 {
            ("is", "it")
        } else {
            ("are", "them")
        };
        Search {
            text: format!(
                "{lines}\n{names} {verb} not installed. The person can install {pronoun} from the suggestion in the chat; call the tool after that."
            ),
            found,
            suggest: packages,
        }
    }

    fn hints(&self, caller: &str, message: &str, own: &[&str]) -> Option<String> {
        let entries: Vec<CapabilityEntry> = self
            .entries_for(caller)
            .into_iter()
            .filter(|e| matches!(e.kind, CapabilityKind::Tool | CapabilityKind::Event))
            .collect();
        let rows: Vec<SearchRow> = entries.iter().map(search_row).collect();
        let lines: Vec<String> = rank_message(&rows, message, rows.len())
            .into_iter()
            .map(|i| &entries[i])
            .filter(|e| is_callable(e) && !own.contains(&e.name.as_str()))
            .take(SEARCH_DEFAULT as usize)
            .map(named_line)
            .collect();
        (!lines.is_empty()).then(|| lines.join("\n"))
    }
}
