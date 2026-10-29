//! What a hosted view sends: a message to a conversation of its app, as
//! the view's words, and the bytes it uploads.

use authority::http::{body_of, fault, refused};
use authority::principals::Caller;
use axum::Extension;
use axum::Json;
use axum::body::Bytes;
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use base64::Engine;
use contract::asset::{AssetOwner, AssetOwnerKind};
use contract::events::PlatformEvent;
use contract::principal::{Origin, PrincipalRef};
use contract::session::{ChipSlot, PostedMessage, UserPart};
use contract::surface::ErrorCode;
use ports::sessions::CreateOptions;
use serde_json::{Value, json};
use toolkit::js;

use crate::Shared;
use crate::contexts::{BASE64, CONTEXT_CHARS, checked_block, title_of};

/// The largest upload a view makes, in bytes.
const UPLOAD_BYTES: usize = 64 * 1024 * 1024;

/// `POST /views/messages`, a hosted view's `ui/message`. Its untitled
/// words are the message's text and its untitled pictures are attached to
/// it; every other block is a chip of the view. Sent, the message carries
/// the window's chips as well and goes, as the view's words, to the
/// conversation that shows the view, or for a view that fills a tab to the
/// conversation of its app that `session` names, which its `slot` shows,
/// with the chips the view aimed at that slot, or with `target: "new"` to
/// a new conversation of the same app and agent; it is sent only on a
/// click inside the view. Not sent, its text comes back as the composer's
/// draft.
pub(crate) async fn message(
    State(views): State<Shared>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Response {
    let raw = String::from_utf8_lossy(&body);
    if js::length(&raw) > CONTEXT_CHARS {
        return refused(
            ErrorCode::Invalid,
            format!("a view's message is at most {CONTEXT_CHARS} characters"),
        );
    }
    let Ok(Value::Object(body)) = serde_json::from_str::<Value>(&raw) else {
        return refused(
            ErrorCode::Invalid,
            "the body is { instance, content, target?, send?, activation?, session?, slot? }",
        );
    };
    let view = match views.instance_of(&caller, body.get("instance")) {
        Ok(view) => view,
        Err(no) => return no.into_response(),
    };
    let Some(Value::Array(content)) = body.get("content") else {
        return refused(ErrorCode::Invalid, "content is a list of content blocks");
    };
    let new = match body.get("target") {
        None => false,
        Some(Value::String(target)) if target == "active" => false,
        Some(Value::String(target)) if target == "new" => true,
        Some(_) => return refused(ErrorCode::Invalid, "target is \"active\" or \"new\""),
    };
    let mut blocks = Vec::new();
    for (at, value) in content.iter().enumerate() {
        match checked_block(value, at) {
            Ok(block) => blocks.push(block),
            Err(words) => return refused(ErrorCode::Invalid, words),
        }
    }
    let mut said = Vec::new();
    let mut pictures = Vec::new();
    let mut chips = Vec::new();
    for block in blocks {
        let untitled = title_of(&block).is_none();
        match block.kind.as_str() {
            "text" if untitled => said.push(
                block
                    .fields
                    .get("text")
                    .and_then(Value::as_str)
                    .unwrap_or_default()
                    .to_string(),
            ),
            "image" if untitled => pictures.push(block),
            _ => chips.push(block),
        }
    }
    let words = js::trim(&said.join("\n\n")).to_string();
    let activation = body.get("activation") == Some(&Value::Bool(true));
    if body.get("send") == Some(&Value::Bool(false)) {
        let kept: Vec<_> = pictures.into_iter().chain(chips).collect();
        if !kept.is_empty() {
            views.contexts.add(&view, kept, None, activation);
        }
        return Json(json!({ "draft": words })).into_response();
    }
    if !activation {
        return refused(
            ErrorCode::Refused,
            format!(
                "{} sends a message only on a click inside the view",
                view.app
            ),
        );
    }
    let named = body.get("session");
    if named.is_some() && (view.session.is_some() || !named.is_some_and(Value::is_string)) {
        return refused(
            ErrorCode::Invalid,
            "session names a conversation, for a view that fills a tab and belongs to none",
        );
    }
    let slot = match body.get("slot") {
        None => None,
        Some(Value::String(id)) if named.is_some() => Some(ChipSlot {
            instance: view.instance.clone(),
            id: id.clone(),
        }),
        Some(_) => {
            return refused(
                ErrorCode::Invalid,
                "slot is the id of the slot that shows the conversation session names",
            );
        }
    };
    let Some(home) = view
        .session
        .clone()
        .or_else(|| named.and_then(Value::as_str).map(str::to_string))
    else {
        return refused(
            ErrorCode::Refused,
            format!(
                "{} belongs to no conversation; it can leave its words in the composer",
                view.app
            ),
        );
    };
    let shown = match views.store.summary(&home) {
        Ok(Some(shown)) => shown,
        Ok(None) => {
            return refused(
                ErrorCode::NotFound,
                "the conversation this view belongs to is gone",
            );
        }
        Err(e) => return fault(e),
    };
    if view.session.is_none() && shown.app != view.app {
        return refused(
            ErrorCode::Refused,
            format!("{home} is no conversation of {}", view.app),
        );
    }
    let agent = match views.catalogue.agent_of(&shown.app, &shown.agent) {
        Ok(agent) => agent,
        Err(words) => return refused(ErrorCode::Refused, words),
    };
    let by = PrincipalRef::App {
        id: view.app.clone(),
    };
    let session = if new {
        match views.store.create(CreateOptions {
            app: shown.app.clone(),
            app_version: agent.version,
            agent: shown.agent.clone(),
            project: None,
            started_by: None,
            forked_from: None,
            spawned_by: None,
            authority_session: None,
            by: by.clone(),
            origin: Origin::View,
        }) {
            Ok(session) => session,
            Err(e) => return fault(e),
        }
    } else {
        home
    };
    if !chips.is_empty() {
        views.contexts.add(&view, chips, None, true);
    }
    let mut parts = Vec::new();
    if !words.is_empty() {
        parts.push(UserPart::Text { text: words });
    }
    for (at, picture) in pictures.iter().enumerate() {
        let media_type = picture
            .fields
            .get("mimeType")
            .and_then(Value::as_str)
            .unwrap_or_default();
        let data = picture
            .fields
            .get("data")
            .and_then(Value::as_str)
            .unwrap_or_default();
        let name = format!("picture {}", at + 1);
        let bytes = match BASE64.decode(data) {
            Ok(bytes) => bytes,
            Err(e) => return fault(e),
        };
        let asset = match views.assets.publish(
            &bytes,
            media_type,
            &AssetOwner {
                kind: AssetOwnerKind::Session,
                id: session.clone(),
            },
            Some(&name),
        ) {
            Ok(asset) => asset,
            Err(e) => return fault(e),
        };
        parts.push(UserPart::Asset {
            asset: asset.id,
            name,
            media_type: media_type.to_string(),
        });
    }
    match views
        .contexts
        .take(&caller.attachment.id, &session, slot.as_ref())
    {
        Ok(context) => parts.extend(context),
        Err(words) => return fault(words),
    }
    if parts.is_empty() {
        return refused(ErrorCode::Invalid, "the message has nothing to send");
    }
    if let Err(words) = views.harness.post(
        &session,
        PostedMessage {
            parts,
            by,
            origin: Origin::View,
        },
    ) {
        return fault(words);
    }
    views.surface.note_message(&session, &caller.attachment);
    (views.emit)(PlatformEvent::SessionChanged {
        session: session.clone(),
    });
    (StatusCode::ACCEPTED, Json(json!({ "session": session }))).into_response()
}

/// `POST /views/assets`, a hosted view's `hearthscale/ui/upload-file`:
/// its bytes become an asset of the conversation it belongs to, else of
/// its app.
pub(crate) async fn upload(
    State(views): State<Shared>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Response {
    let body = body_of(&body);
    let view = match views.instance_of(&caller, body.get("instance")) {
        Ok(view) => view,
        Err(no) => return no.into_response(),
    };
    let text = |key: &str| body.get(key).and_then(Value::as_str);
    let (Some(name), Some(media_type), Some(blob)) =
        (text("name"), text("mediaType"), text("blob"))
    else {
        return refused(
            ErrorCode::Invalid,
            "the body is { instance, name, mediaType, blob }",
        );
    };
    let bytes = match BASE64.decode(blob) {
        Ok(bytes) => bytes,
        Err(e) => return fault(e),
    };
    if bytes.len() > UPLOAD_BYTES {
        return refused(
            ErrorCode::Invalid,
            format!("a view uploads at most {UPLOAD_BYTES} bytes"),
        );
    }
    match views
        .assets
        .publish(&bytes, media_type, &owner_of(&view), Some(name))
    {
        Ok(asset) => (StatusCode::CREATED, Json(json!({ "asset": asset.id }))).into_response(),
        Err(e) => fault(e),
    }
}

/// Whose assets a view reads and uploads: the conversation it belongs to,
/// else its app's.
pub(crate) fn owner_of(view: &authority::tokens::ViewInstance) -> AssetOwner {
    match &view.session {
        Some(session) => AssetOwner {
            kind: AssetOwnerKind::Session,
            id: session.clone(),
        },
        None => AssetOwner {
            kind: AssetOwnerKind::App,
            id: view.app.clone(),
        },
    }
}
