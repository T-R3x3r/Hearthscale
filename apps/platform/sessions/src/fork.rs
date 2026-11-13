//! A fork: a new session of the same app, agent and project that starts
//! with a copy of one path of the source, root to the chosen entry, with
//! fresh entry ids. It shows the source's title until its own first
//! exchange names it, and carries the chosen card, the folders and files
//! attached to the source, the descriptions of the source's pictures, the
//! calls the copied agent messages propose with the calls made under them,
//! each with who decided it, the fold and clearing watermark when they
//! point into the path, and a reference to every asset the copied entries
//! name. The copied turns have no `turn.started` of their own. The source
//! is never touched.

use std::collections::{HashMap, HashSet};

use contract::app::Reasoning;
use contract::asset::{AssetOwner, AssetOwnerKind};
use contract::principal::{Origin, PrincipalRef};
use contract::session::{Content, Entry, EntryBody, ForkPoint, SessionRoot, UserPart};
use ports::sessions::{AppendOptions, CreateOptions};
use store::sessions::path_to;

use crate::Sessions;

/// Every asset the entry's content names, with the name it carries.
fn assets_of(entry: &Entry) -> Vec<(String, Option<String>)> {
    let named = |content: &Content| match content {
        Content::Asset { asset, name, .. } => Some((asset.clone(), name.clone())),
        _ => None,
    };
    match &entry.body {
        EntryBody::UserMessage { parts, .. } => parts
            .iter()
            .filter_map(|part| match part {
                UserPart::Asset { asset, name, .. } => Some((asset.clone(), Some(name.clone()))),
                UserPart::Context { content, .. } => named(content),
                _ => None,
            })
            .collect(),
        EntryBody::ToolResult { content, .. } => content.iter().filter_map(named).collect(),
        _ => Vec::new(),
    }
}

/// The assets the copied entries name, each once, with the name it carries.
type Named = Vec<(String, Option<String>)>;

fn note(entry: &Entry, named: &mut Named) {
    for (asset, label) in assets_of(entry) {
        if !named.iter().any(|(a, _)| *a == asset) {
            named.push((asset, label));
        }
    }
}

/// A tree entry's body with another parent.
fn with_parent(body: &EntryBody, to: Option<String>) -> EntryBody {
    let mut body = body.clone();
    match &mut body {
        EntryBody::UserMessage { parent, .. }
        | EntryBody::AgentMessage { parent, .. }
        | EntryBody::AppEntry { parent, .. }
        | EntryBody::BudgetReached { parent, .. }
        | EntryBody::RepairInterrupted { parent, .. } => *parent = to,
        EntryBody::ToolResult { parent, .. } => *parent = Some(to),
        _ => {}
    }
    body
}

/// What a fork copies of its source.
struct Source {
    app: String,
    app_version: String,
    agent: String,
    leaf: Option<String>,
    known: HashSet<String>,
    model: Option<String>,
    reasoning: Option<Reasoning>,
    place: Option<String>,
    roots: Vec<SessionRoot>,
    path: Vec<Entry>,
    entries: Vec<Entry>,
    described: Vec<Entry>,
    fold: Option<Entry>,
    cleared: Option<Entry>,
}

pub fn fork_session(
    s: &Sessions,
    id: &str,
    leaf: Option<&str>,
    by: &PrincipalRef,
) -> Result<String, String> {
    let store = &s.store;
    let words = |e: store::Error| e.to_string();
    let source = store
        .with_session(id, |state| {
            let mut described: Vec<usize> = state.descriptions.values().copied().collect();
            described.sort_unstable();
            let leaf_id = leaf.map(String::from).or_else(|| state.leaf.clone());
            Source {
                app: state.created.app.clone(),
                app_version: state.created.app_version.clone(),
                agent: state.created.agent.clone(),
                path: path_to(state, leaf_id.as_deref()),
                leaf: leaf_id,
                known: state.by_id.keys().cloned().collect(),
                model: state.model.clone(),
                reasoning: state.reasoning,
                place: state.place.clone(),
                roots: state.roots.clone(),
                entries: state.entries.clone(),
                described: described
                    .into_iter()
                    .map(|i| state.entries[i].clone())
                    .collect(),
                fold: state.fold.map(|i| state.entries[i].clone()),
                cleared: state.cleared.map(|i| state.entries[i].clone()),
            }
        })
        .map_err(words)?
        .ok_or_else(|| format!("no session {id}"))?;
    if let Some(leaf) = &source.leaf
        && !source.known.contains(leaf)
    {
        return Err(format!("no entry {leaf} in this session"));
    }
    let project = store
        .summary(id)
        .map_err(words)?
        .and_then(|summary| summary.project);
    let forked = store
        .create(CreateOptions {
            app: source.app.clone(),
            app_version: source.app_version.clone(),
            agent: source.agent.clone(),
            project,
            started_by: None,
            forked_from: Some(ForkPoint {
                session: id.to_string(),
                leaf: source.leaf.clone().unwrap_or_default(),
            }),
            spawned_by: None,
            authority_session: None,
            by: by.clone(),
            origin: Origin::User,
        })
        .map_err(words)?;
    let as_user = || AppendOptions {
        by: by.clone(),
        origin: Origin::User,
        fsync: false,
    };
    if source.model.is_some() || source.reasoning.is_some() || source.place.is_some() {
        store
            .append(
                &forked,
                EntryBody::SessionSettings {
                    model: source.model.clone().map(Some),
                    reasoning: source.reasoning.map(Some),
                    place: source.place.clone().map(Some),
                },
                as_user(),
            )
            .map_err(words)?;
    }
    if !source.roots.is_empty() {
        store
            .append(
                &forked,
                EntryBody::SessionRoots {
                    attached: source.roots.clone(),
                },
                as_user(),
            )
            .map_err(words)?;
    }
    let as_was = |entry: &Entry| AppendOptions {
        by: entry.by.clone(),
        origin: entry.origin,
        fsync: false,
    };
    for described in &source.described {
        store
            .append(&forked, described.body.clone(), as_was(described))
            .map_err(words)?;
    }
    let mut prepared: HashMap<&str, &Entry> = HashMap::new();
    let mut under: HashMap<&str, Vec<&Entry>> = HashMap::new();
    let mut nested_results: HashMap<&str, &Entry> = HashMap::new();
    let mut decisions: HashMap<&str, Vec<&Entry>> = HashMap::new();
    for e in &source.entries {
        match &e.body {
            EntryBody::ConsentDecision { call_id, .. } => {
                decisions.entry(call_id).or_default().push(e);
            }
            EntryBody::CallPrepared {
                call_id, under: u, ..
            } => {
                prepared.insert(call_id, e);
                if let Some(u) = u {
                    under.entry(u).or_default().push(e);
                }
            }
            EntryBody::ToolResult {
                call_id,
                under: Some(_),
                ..
            } => {
                nested_results.insert(call_id, e);
            }
            _ => {}
        }
    }
    let mut ids: HashMap<String, String> = HashMap::new();
    let mut named: Named = Vec::new();
    // A copied proposal comes with the decisions on it, so the fork's row
    // of the call shows who decided it.
    let copy = |entry: &Entry, named: &mut Named| -> Result<(), String> {
        store
            .append(&forked, entry.body.clone(), as_was(entry))
            .map_err(words)?;
        note(entry, named);
        if let EntryBody::CallPrepared { call_id, .. } = &entry.body {
            for decision in decisions.get(call_id.as_str()).into_iter().flatten() {
                store
                    .append(&forked, decision.body.clone(), as_was(decision))
                    .map_err(words)?;
            }
        }
        Ok(())
    };
    // A call made under a copied call comes with its result; one the source
    // holds no result for stays out, because nothing in the fork settles it.
    fn copy_under(
        call: &str,
        under: &HashMap<&str, Vec<&Entry>>,
        nested: &HashMap<&str, &Entry>,
        named: &mut Named,
        copy: &dyn Fn(&Entry, &mut Named) -> Result<(), String>,
    ) -> Result<(), String> {
        for prepared in under.get(call).into_iter().flatten() {
            let EntryBody::CallPrepared { call_id, .. } = &prepared.body else {
                continue;
            };
            let Some(result) = nested.get(call_id.as_str()) else {
                continue;
            };
            copy(prepared, named)?;
            copy(result, named)?;
            copy_under(call_id, under, nested, named, copy)?;
        }
        Ok(())
    }
    for entry in &source.path {
        let parent = entry
            .tree_parent()
            .flatten()
            .and_then(|p| ids.get(p).cloned());
        let fresh = store
            .append(&forked, with_parent(&entry.body, parent), as_was(entry))
            .map_err(words)?;
        ids.insert(entry.id.clone(), fresh.id);
        note(entry, &mut named);
        let EntryBody::AgentMessage { tool_calls, .. } = &entry.body else {
            continue;
        };
        // A call keeps its id, so its copy still names the proposal and
        // result.
        for call in tool_calls.iter().flatten() {
            let Some(prepared) = prepared.get(call.id.as_str()) else {
                continue;
            };
            copy(prepared, &mut named)?;
            copy_under(&call.id, &under, &nested_results, &mut named, &copy)?;
        }
    }
    let on_path: HashSet<&str> = source.path.iter().map(|e| e.id.as_str()).collect();
    if let Some(fold) = &source.fold
        && let EntryBody::CompactionFolded {
            tail_start, kept, ..
        } = &fold.body
        && on_path.contains(tail_start.as_str())
    {
        let mut body = fold.body.clone();
        if let EntryBody::CompactionFolded {
            tail_start: start,
            kept: copied,
            ..
        } = &mut body
        {
            *start = ids.get(tail_start).cloned().unwrap_or_default();
            *copied = kept.iter().filter_map(|k| ids.get(k).cloned()).collect();
        }
        store.append(&forked, body, as_was(fold)).map_err(words)?;
    }
    if let Some(cleared) = &source.cleared
        && let EntryBody::CompactionCleared { watermark, rounds } = &cleared.body
        && on_path.contains(watermark.as_str())
    {
        store
            .append(
                &forked,
                EntryBody::CompactionCleared {
                    watermark: ids.get(watermark).cloned().unwrap_or_default(),
                    rounds: *rounds,
                },
                as_was(cleared),
            )
            .map_err(words)?;
    }
    let results: HashSet<&str> = source
        .path
        .iter()
        .filter_map(|e| match &e.body {
            EntryBody::ToolResult { call_id, .. } => Some(call_id.as_str()),
            _ => None,
        })
        .collect();
    for clipped in &source.entries {
        if let EntryBody::CompactionClipped { call_id, .. } = &clipped.body
            && results.contains(call_id.as_str())
        {
            store
                .append(&forked, clipped.body.clone(), as_was(clipped))
                .map_err(words)?;
        }
    }
    let source_owner = AssetOwner {
        kind: AssetOwnerKind::Session,
        id: id.to_string(),
    };
    let forked_owner = AssetOwner {
        kind: AssetOwnerKind::Session,
        id: forked.clone(),
    };
    for (asset, label) in named {
        let held = s.assets.get(&asset).map_err(words)?;
        let Some(held) = held.filter(|_| s.assets.held(&asset, &source_owner).unwrap_or(false))
        else {
            continue;
        };
        let bytes = std::fs::read(s.assets.path(&asset)).map_err(|e| e.to_string())?;
        s.assets
            .publish(&bytes, &held.media_type, &forked_owner, label.as_deref())
            .map_err(words)?;
    }
    Ok(forked)
}
