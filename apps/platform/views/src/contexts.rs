//! The context the views push. Each block a view pushes with
//! `ui/update-model-context` is a chip of the window that hosts it, until
//! the person removes it, it rides the window's next message, the window
//! ends, or the view's app is switched off, updated or removed; a chip
//! outlives the view's frame. Once the person removed a chip of a view,
//! the view adds none until the person acts in it.

use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use authority::http::refused;
use authority::principals::Caller;
use authority::tokens::{Attachments, ViewInstance};
use axum::Extension;
use axum::Json;
use axum::body::Bytes;
use axum::extract::{Path, State};
use axum::response::{IntoResponse, Response};
use base64::Engine;
use base64::engine::{DecodePaddingMode, GeneralPurpose, GeneralPurposeConfig};
use contract::asset::{AssetOwner, AssetOwnerKind};
use contract::events::{ModelContextState, PlatformEvent};
use contract::session::{Content, UserPart};
use contract::surface::ErrorCode;
use contract::views::{ContentBlock, ContextChip};
use serde_json::{Map, Value, json};
use store::assets::AssetStore;
use toolkit::ids::short_id;
use toolkit::js;

use crate::{Emit, Shared};

/// The most one update of a view's context, or one message, may carry, in
/// characters of its JSON.
pub(crate) const CONTEXT_CHARS: usize = 8 * 1024 * 1024;

/// The longest chip label kept.
const TITLE_CHARS: usize = 200;

/// How long a click keeps a frame's user activation in Chromium. A click
/// in a view before the person removed its chip still counts within this
/// time after the removal, so the view's context comes back only on an
/// update this long after it.
const ACTIVATION: Duration = Duration::from_secs(5);

/// Base64 as Node's `Buffer.from(text, 'base64')` reads it: with or
/// without its padding.
pub(crate) const BASE64: GeneralPurpose = GeneralPurpose::new(
    &base64::alphabet::STANDARD,
    GeneralPurposeConfig::new()
        .with_decode_padding_mode(DecodePaddingMode::Indifferent)
        .with_decode_allow_trailing_bits(true),
);

/// A content block of an update or a message, checked: text, a picture or
/// a sound in base64, a resource link, or an embedded resource of text or
/// base64.
pub(crate) fn checked_block(value: &Value, at: usize) -> Result<ContentBlock, String> {
    let fault = |what: &str| format!("content block {} {what}", at + 1);
    let Some(object) = value.as_object() else {
        return Err(fault("has no type"));
    };
    let Some(kind) = object.get("type").and_then(Value::as_str) else {
        return Err(fault("has no type"));
    };
    let text = |key: &str| object.get(key).is_some_and(Value::is_string);
    match kind {
        "text" if !text("text") => return Err(fault("has no text")),
        "image" | "audio" if !text("data") || !text("mimeType") => {
            return Err(fault("needs data and mimeType"));
        }
        "resource_link" if !text("uri") => return Err(fault("has no uri")),
        "resource" => {
            let resource = object.get("resource").and_then(Value::as_object);
            let whole = resource.is_some_and(|r| {
                r.get("uri").is_some_and(Value::is_string)
                    && (r.get("text").is_some_and(Value::is_string)
                        || r.get("blob").is_some_and(Value::is_string))
            });
            if !whole {
                return Err(fault("needs a resource with a uri and its text or blob"));
            }
        }
        "text" | "image" | "audio" | "resource_link" => {}
        other => {
            return Err(fault(&format!(
                "is of a type the host does not take: {other}"
            )));
        }
    }
    let mut fields = object.clone();
    fields.shift_remove("type");
    Ok(ContentBlock {
        kind: kind.to_string(),
        fields,
    })
}

/// The label a block names for its chip: its `openai/title`, trimmed.
pub(crate) fn title_of(block: &ContentBlock) -> Option<String> {
    let title = block
        .fields
        .get("_meta")
        .and_then(Value::as_object)
        .and_then(|meta| meta.get("openai/title"))
        .and_then(Value::as_str)
        .map(js::trim)
        .filter(|title| !title.is_empty())?;
    Some(js::slice(title, 0, TITLE_CHARS))
}

/// A block's text field.
fn field<'a>(block: &'a ContentBlock, key: &str) -> Option<&'a str> {
    block.fields.get(key).and_then(Value::as_str)
}

#[derive(Default)]
struct Held {
    /// The chips of each window, in the order the views pushed them.
    chips: HashMap<String, Vec<ContextChip>>,
    /// The window of each view that pushed, and the id of its last
    /// update.
    updates: HashMap<String, (String, String)>,
    /// The views whose chip the person removed: their window, and when.
    muted: HashMap<String, (String, Instant)>,
}

/// The chips each window holds.
pub struct ViewContexts {
    held: Mutex<Held>,
    attachments: Arc<Attachments>,
    assets: Arc<AssetStore>,
    emit: Emit,
}

impl ViewContexts {
    pub fn new(attachments: Arc<Attachments>, assets: Arc<AssetStore>, emit: Emit) -> ViewContexts {
        ViewContexts {
            held: Mutex::new(Held::default()),
            attachments,
            assets,
            emit,
        }
    }

    fn lock(&self) -> MutexGuard<'_, Held> {
        self.held.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Whether a view's context is taken: always, but from a view whose
    /// chip the person removed, only once the person acts in it again.
    fn heard(held: &mut Held, view: &ViewInstance, activation: bool) -> bool {
        let Some((_, at)) = held.muted.get(&view.instance) else {
            return true;
        };
        if !activation || at.elapsed() < ACTIVATION {
            return false;
        }
        held.muted.remove(&view.instance);
        true
    }

    /// A view's update: its blocks, and its structured content as one more
    /// chip, replace the chips it pushed before. A view whose chip the
    /// person removed changes nothing until an update a click inside it
    /// started.
    pub fn update(
        &self,
        view: &ViewInstance,
        mut blocks: Vec<ContentBlock>,
        structured: Option<Map<String, Value>>,
        activation: bool,
    ) -> (String, Option<ModelContextState>) {
        let mut held = self.lock();
        if !Self::heard(&mut held, view, activation) {
            let update = held
                .updates
                .get(&view.instance)
                .map(|(_, update)| update.clone())
                .unwrap_or_else(short_id);
            return (update, Self::state(&held, &view.attachment, &view.instance));
        }
        let update = short_id();
        if let Some(chips) = held.chips.get_mut(&view.attachment) {
            chips.retain(|c| c.instance != view.instance);
        }
        held.updates.insert(
            view.instance.clone(),
            (view.attachment.clone(), update.clone()),
        );
        if let Some(structured) = structured {
            let mut fields = Map::new();
            fields.insert("structuredContent".into(), Value::Object(structured));
            blocks.push(ContentBlock {
                kind: "structured".into(),
                fields,
            });
        }
        drop(held);
        self.add(view, blocks, activation);
        let held = self.lock();
        (update, Self::state(&held, &view.attachment, &view.instance))
    }

    /// More chips of a view, after the ones it holds; none from a view
    /// whose chip the person removed, until a click inside it started
    /// them.
    pub fn add(&self, view: &ViewInstance, blocks: Vec<ContentBlock>, activation: bool) {
        {
            let mut held = self.lock();
            if !Self::heard(&mut held, view, activation) {
                return;
            }
            held.updates
                .entry(view.instance.clone())
                .or_insert_with(|| (view.attachment.clone(), short_id()));
            let chips = blocks.into_iter().map(|block| ContextChip {
                id: short_id(),
                app: view.app.clone(),
                instance: view.instance.clone(),
                title: title_of(&block),
                block,
            });
            held.chips
                .entry(view.attachment.clone())
                .or_default()
                .extend(chips);
        }
        self.tell(&view.attachment, &view.instance);
    }

    /// The chips a window holds: a chip stays until the person removes it,
    /// a message takes it, the window ends, or its view's app is switched
    /// off, updated or removed, also after the window released the view.
    pub fn list(&self, attachment: &str) -> Vec<ContextChip> {
        let mut held = self.lock();
        let live: Vec<ContextChip> = held
            .chips
            .get(attachment)
            .into_iter()
            .flatten()
            .filter(|c| self.attachments.keeps_chips_of(attachment, &c.instance))
            .cloned()
            .collect();
        held.chips.insert(attachment.to_string(), live.clone());
        live
    }

    /// The person removes one chip; false when the window holds none by
    /// that id.
    pub fn remove(&self, attachment: &str, id: &str) -> bool {
        let held_now = self.list(attachment);
        let Some(gone) = held_now.iter().find(|c| c.id == id).cloned() else {
            return false;
        };
        let last = {
            let mut held = self.lock();
            if let Some(chips) = held.chips.get_mut(attachment) {
                chips.retain(|c| c.id != gone.id);
            }
            held.muted.insert(
                gone.instance.clone(),
                (attachment.to_string(), Instant::now()),
            );
            !held_now
                .iter()
                .any(|c| c.instance == gone.instance && c.id != gone.id)
        };
        if last {
            self.attachments.chips_gone(&gone.instance);
        }
        self.tell(attachment, &gone.instance);
        true
    }

    /// Every chip a window holds, as the parts of the message it sends to
    /// a session; the chips are gone after. A picture, a sound or a file
    /// becomes an asset of that session.
    pub fn take(&self, attachment: &str, session: &str) -> Result<Vec<UserPart>, String> {
        let held = self.list(attachment);
        if held.is_empty() {
            return Ok(Vec::new());
        }
        let mut parts = Vec::new();
        for chip in &held {
            parts.push(UserPart::Context {
                app: chip.app.clone(),
                title: chip.title.clone(),
                content: self.content_of(chip, session)?,
            });
        }
        self.lock().chips.remove(attachment);
        let mut told = HashSet::new();
        for chip in &held {
            if told.insert(chip.instance.clone()) {
                self.attachments.chips_gone(&chip.instance);
                self.tell(attachment, &chip.instance);
            }
        }
        Ok(parts)
    }

    /// A window released a view: what the view itself kept goes, and its
    /// chips stay.
    pub fn released(&self, view: &ViewInstance) {
        let chips = {
            let mut held = self.lock();
            held.updates.remove(&view.instance);
            held.muted.remove(&view.instance);
            held.chips
                .get(&view.attachment)
                .is_some_and(|chips| chips.iter().any(|c| c.instance == view.instance))
        };
        if !chips {
            self.attachments.chips_gone(&view.instance);
        }
    }

    /// A window ended: its chips and what its views kept go with it.
    pub fn ended(&self, attachment: &str) {
        let mut held = self.lock();
        held.chips.remove(attachment);
        held.updates.retain(|_, (window, _)| window != attachment);
        held.muted.retain(|_, (window, _)| window != attachment);
    }

    /// What a view's `openai/modelContext` holds: its last update's id and
    /// the blocks of its chips that are left; none when none is left.
    fn state(held: &Held, attachment: &str, instance: &str) -> Option<ModelContextState> {
        let own: Vec<&ContextChip> = held
            .chips
            .get(attachment)
            .into_iter()
            .flatten()
            .filter(|c| c.instance == instance)
            .collect();
        let (_, update) = held.updates.get(instance)?;
        if own.is_empty() {
            return None;
        }
        let structured = own.iter().find(|c| c.block.kind == "structured");
        let content = own
            .iter()
            .filter(|c| Some(c.id.as_str()) != structured.map(|s| s.id.as_str()))
            .map(|c| match serde_json::to_value(&c.block) {
                Ok(Value::Object(block)) => block,
                _ => Map::new(),
            })
            .collect();
        Some(ModelContextState {
            update_id: update.clone(),
            content: Some(content),
            structured_content: structured.and_then(|s| {
                s.block
                    .fields
                    .get("structuredContent")
                    .and_then(Value::as_object)
                    .cloned()
            }),
        })
    }

    fn tell(&self, attachment: &str, instance: &str) {
        let state = Self::state(&self.lock(), attachment, instance);
        (self.emit)(PlatformEvent::ViewContext {
            to: attachment.to_string(),
            instance: instance.to_string(),
            state,
        });
    }

    /// Bytes in base64 kept as an asset of a session.
    fn kept(
        &self,
        base64: &str,
        media_type: &str,
        session: &str,
        name: &str,
    ) -> Result<Content, String> {
        let bytes = BASE64.decode(base64).map_err(|e| e.to_string())?;
        let asset = self
            .assets
            .publish(
                &bytes,
                media_type,
                &AssetOwner {
                    kind: AssetOwnerKind::Session,
                    id: session.to_string(),
                },
                Some(name),
            )
            .map_err(|e| e.to_string())?;
        Ok(Content::Asset {
            asset: asset.id,
            media_type: media_type.to_string(),
            name: Some(name.to_string()),
        })
    }

    /// A chip as the content of a message's part.
    fn content_of(&self, chip: &ContextChip, session: &str) -> Result<Content, String> {
        let block = &chip.block;
        match block.kind.as_str() {
            "text" => Ok(Content::Text {
                text: field(block, "text").unwrap_or_default().to_string(),
            }),
            "image" | "audio" => {
                let fallback = if block.kind == "image" {
                    "picture"
                } else {
                    "sound"
                };
                let name = chip.title.clone().unwrap_or_else(|| fallback.to_string());
                self.kept(
                    field(block, "data").unwrap_or_default(),
                    field(block, "mimeType").unwrap_or_default(),
                    session,
                    &name,
                )
            }
            "resource_link" => Ok(Content::ResourceLink {
                uri: field(block, "uri").unwrap_or_default().to_string(),
                name: field(block, "name").map(str::to_string),
            }),
            "resource" => {
                let resource = block.fields.get("resource").and_then(Value::as_object);
                let text = |key: &str| {
                    resource
                        .and_then(|r| r.get(key))
                        .and_then(Value::as_str)
                        .map(str::to_string)
                };
                if let Some(text) = text("text") {
                    return Ok(Content::Text { text });
                }
                let uri = text("uri").unwrap_or_default();
                let media_type =
                    text("mimeType").unwrap_or_else(|| "application/octet-stream".into());
                let name = chip.title.clone().unwrap_or(uri);
                self.kept(
                    &text("blob").unwrap_or_default(),
                    &media_type,
                    session,
                    &name,
                )
            }
            _ => Ok(Content::Text {
                text: js::stringify(
                    block
                        .fields
                        .get("structuredContent")
                        .unwrap_or(&Value::Null),
                ),
            }),
        }
    }
}

/// `POST /views/context`, a hosted view's `ui/update-model-context`: its
/// blocks become chips of the window, in place of the chips it pushed
/// before; `activation` is whether a click inside the view started it.
pub(crate) async fn update(
    State(views): State<Shared>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Response {
    let raw = String::from_utf8_lossy(&body);
    if js::length(&raw) > CONTEXT_CHARS {
        return refused(
            ErrorCode::Invalid,
            format!("a view's context is at most {CONTEXT_CHARS} characters"),
        );
    }
    let Ok(Value::Object(body)) = serde_json::from_str::<Value>(&raw) else {
        return refused(
            ErrorCode::Invalid,
            "the body is { instance, content?, structuredContent?, activation? }",
        );
    };
    let view = match views.instance_of(&caller, body.get("instance")) {
        Ok(view) => view,
        Err(no) => return no.into_response(),
    };
    let content = match body.get("content") {
        None => Vec::new(),
        Some(Value::Array(content)) => content.clone(),
        Some(_) => return refused(ErrorCode::Invalid, "content is a list of content blocks"),
    };
    let structured = match body.get("structuredContent") {
        None => None,
        Some(Value::Object(structured)) => Some(structured.clone()),
        Some(_) => return refused(ErrorCode::Invalid, "structuredContent is an object"),
    };
    let mut blocks = Vec::new();
    for (at, value) in content.iter().enumerate() {
        match checked_block(value, at) {
            Ok(block) => blocks.push(block),
            Err(words) => return refused(ErrorCode::Invalid, words),
        }
    }
    let activation = body.get("activation") == Some(&Value::Bool(true));
    let (update, state) = views.contexts.update(&view, blocks, structured, activation);
    Json(json!({ "updateId": update, "state": state })).into_response()
}

/// `GET /views/context`: the chips the calling window holds.
pub(crate) async fn list(
    State(views): State<Shared>,
    Extension(caller): Extension<Caller>,
) -> Response {
    Json(views.contexts.list(&caller.attachment.id)).into_response()
}

/// `DELETE /views/context/{chip}`: the person removes one chip of the
/// calling window.
pub(crate) async fn remove(
    State(views): State<Shared>,
    Extension(caller): Extension<Caller>,
    Path(chip): Path<String>,
) -> Response {
    if !views.contexts.remove(&caller.attachment.id, &chip) {
        return refused(ErrorCode::NotFound, "this window holds no such chip");
    }
    Json(json!({ "removed": true })).into_response()
}
