//! The previews of an open form: `POST /asks/{id}/previews` with
//! `{ field, uri }` opens the preview the form's server names for one
//! resource a field offers, read from the form itself, so a window shows
//! only what the server offered. A preview that calls one of the server's
//! tools runs as the person's act outside any conversation, on the
//! dispatcher's one path with its consent, and answers the tool's result
//! and the view that renders it; one that names a resource answers the
//! resource's text.

use apps::opens::FILE_SCHEME;
use axum::Json;
use axum::body::Bytes;
use axum::extract::{Path, State};
use axum::response::{IntoResponse, Response};
use contract::catalogue::AppCallResult;
use contract::principal::PrincipalRef;
use contract::session::{Ask, AskKind, Content, CoreAskKind};
use contract::surface::ErrorCode;
use serde_json::{Map, Value};
use toolkit::js;

use crate::{Shared, refusal, refused};

/// What a form names as the preview of one resource of one field.
enum Preview {
    /// A tool of its server, with its arguments.
    Tool {
        name: String,
        arguments: Map<String, Value>,
    },
    /// A resource its server serves.
    Resource(String),
}

fn preview_of(schema: Option<&Map<String, Value>>, field: &str, uri: &str) -> Option<Preview> {
    let property = schema?
        .get("properties")?
        .as_object()?
        .get(field)?
        .as_object()?;
    let options = property
        .get("x-openai-input")?
        .as_object()?
        .get("options")?
        .as_array()?;
    let option = options
        .iter()
        .filter_map(Value::as_object)
        .find(|o| o.get("uri").and_then(Value::as_str) == Some(uri))?;
    let target = option
        .get("_meta")?
        .as_object()?
        .get("openai/preview")?
        .as_object()?
        .get("target")?
        .as_object()?;
    match target.get("type").and_then(Value::as_str) {
        Some("mcp_app_tool") => {
            let name = target
                .get("name")?
                .as_str()
                .filter(|n| !js::trim(n).is_empty())?;
            Some(Preview::Tool {
                name: name.to_string(),
                arguments: target
                    .get("arguments")
                    .and_then(Value::as_object)
                    .cloned()
                    .unwrap_or_default(),
            })
        }
        Some("resource_link") => {
            let uri = target.get("uri")?.as_str().filter(|u| !u.is_empty())?;
            Some(Preview::Resource(uri.to_string()))
        }
        _ => None,
    }
}

/// The server that asked: the tool's source, else the app that asked.
fn source_of(ask: &Ask) -> Option<String> {
    ask.facts.source.clone().or(match &ask.principal {
        PrincipalRef::App { id } => Some(id.clone()),
        _ => None,
    })
}

pub(crate) async fn preview(
    State(views): State<Shared>,
    Path(id): Path<String>,
    body: Bytes,
) -> Response {
    let ask = views
        .asks
        .list()
        .into_iter()
        .find(|a| a.id == id && a.kind == AskKind::Core(CoreAskKind::Elicitation));
    let Some(ask) = ask else {
        return refused(ErrorCode::NotFound, "no open form with this id");
    };
    let body: Value = serde_json::from_slice(&body).unwrap_or(Value::Null);
    let (Some(field), Some(uri)) = (
        body.get("field").and_then(Value::as_str),
        body.get("uri").and_then(Value::as_str),
    ) else {
        return refused(ErrorCode::Invalid, "the body is { field, uri }");
    };
    let preview = preview_of(ask.facts.schema.as_ref(), field, uri);
    let (Some(preview), Some(source)) = (preview, source_of(&ask)) else {
        return refused(
            ErrorCode::NotFound,
            format!("the form offers no preview of {uri}"),
        );
    };
    let resource = match preview {
        Preview::Tool { name, arguments } => {
            return match views
                .calls
                .answer(&source, &name, arguments, "Preview")
                .await
            {
                Ok(answer) => Json(answer).into_response(),
                Err(no) => refusal(no),
            };
        }
        Preview::Resource(resource) => resource,
    };
    let read = if resource.starts_with(FILE_SCHEME) {
        views.opened.read(&source, &resource, None)
    } else {
        views
            .mcp
            .read(&source, &resource, None)
            .await
            .map_err(|words| authority::principals::Refusal::new(ErrorCode::NotFound, words))
    };
    let read = match read {
        Ok(read) => read,
        Err(no) => return refusal(no),
    };
    let text = read
        .get("contents")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|content| content.get("text").and_then(Value::as_str))
        .collect::<Vec<_>>()
        .join("\n");
    if text.is_empty() {
        return refused(
            ErrorCode::Unavailable,
            format!("{resource} holds no text to preview"),
        );
    }
    Json(AppCallResult {
        content: vec![Content::Text { text }],
        structured: None,
        view: None,
    })
    .into_response()
}
