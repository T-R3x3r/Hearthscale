//! The model routes: the merged catalogue with its roles and app cards,
//! this device's library and its Server's usage data, the role per kind and
//! the card per app and kind, the cards an app may run a request on or
//! install, a download, the providers, the Servers, a streaming completion,
//! the jobs and a window's dictations.

use std::collections::HashMap;
use std::convert::Infallible;
use std::sync::Arc;

use authority::http::{body_of, fault, refused};
use authority::principals::Caller;
use axum::Router;
use axum::body::{Body, Bytes};
use axum::extract::{DefaultBodyLimit, Path, Query, State};
use axum::http::{HeaderValue, Method, StatusCode, Uri, header};
use axum::response::{IntoResponse, Response};
use axum::routing::{any, delete, get, patch, post, put};
use axum::{Extension, Json};
use contract::app::ModelKind;
use contract::harness::CompletionOptions;
use contract::models::{
    AppLanguages, CHAT, CardState, CompletionDelta, CompletionStop, HubSearch, ModelCard, Priority,
};
use contract::schema::True;
use contract::surface::ErrorCode;
use futures_util::StreamExt;
use ports::LogLevel;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tokio::sync::mpsc;
use tokio_util::sync::CancellationToken;

use crate::openai::{Call, Payload, send, truthy};
use crate::registry::{Error, is_role, listed, model_of, publisher_named};
use crate::{JobOrder, JobRefusal, Models};
use net::http::Answer;

type Shared = Arc<Models>;

/// The most sound one part of a dictation carries: 10 s of 16 kHz 16-bit
/// mono PCM.
const SOUND_MAX: usize = 10 * 16_000 * 2;

/// The job a route names; the routes a view reaches also answer under its
/// prefix, whose own parameter is beside it.
#[derive(Deserialize)]
struct Named {
    id: String,
}

/// The app a caller names: a view's own app whatever it names, else the
/// app the body names.
fn app_of<'a>(caller: &'a Caller, body: &'a Value) -> Option<&'a str> {
    match &caller.view {
        Some(view) => Some(view.app.as_str()),
        None => named(body, "app"),
    }
}

/// The routes under `/models`, for the daemon to nest behind its
/// authentication.
pub fn routes(models: Shared) -> Router {
    Router::new()
        .route("/", get(list))
        .route("/device", get(device))
        .route("/device/cancel", post(device_cancel))
        .route("/device/{owner}/{model}", delete(device_remove))
        .route(
            "/device/{owner}/{model}/settings",
            get(device_settings).put(device_settings_put),
        )
        .route("/telemetry", get(telemetry))
        .route("/telemetry/sharing", put(sharing))
        .route("/telemetry/installation", put(installation))
        .route("/roles/{kind}", put(set_role))
        .route(
            "/apps/{app}/languages",
            get(app_languages).put(set_app_languages),
        )
        .route("/apps/{app}/{kind}", put(set_app_card))
        .route("/cards", get(cards))
        .route("/pull", post(pull))
        .route("/installs", get(installs))
        .route("/servers", get(servers))
        .route("/servers/managed", get(managed))
        .route("/servers/{server}/manage/{*path}", any(manage))
        .route("/servers/{server}/discover", get(discover))
        .route(
            "/servers/{server}/discover/{owner}/{repo}",
            get(discover_repo),
        )
        .route("/complete", post(complete))
        .route("/providers", get(providers).post(create))
        .route("/providers/nearby", get(nearby))
        .route("/providers/{id}", patch(update).delete(remove))
        .route("/providers/{id}/check", post(check))
        .route("/providers/{id}/ask", post(ask))
        .route("/jobs", post(submit))
        .route("/jobs/{id}", get(job))
        .route("/jobs/{id}/cancel", post(cancel))
        .route("/dictations", post(dictate))
        .route(
            "/dictations/{id}/audio",
            post(dictation_sound).layer(DefaultBodyLimit::max(SOUND_MAX)),
        )
        .route("/dictations/{id}/end", post(dictation_end))
        .route("/dictations/{id}/events", get(dictation_events))
        .route("/dictations/{id}", delete(dictation_close))
        .with_state(models)
}

/// The route that answers before any token: the picture of a model's
/// publisher, `/ui/publishers/<server>/<owner>`, which the Hearthscale
/// Server `server` keeps, for the window and the views to show as an
/// image. A publisher that Server knows no picture of answers 404.
pub fn open_routes(models: Shared) -> Router {
    Router::new()
        .route("/ui/publishers/{server}/{owner}", get(publisher_picture))
        .with_state(models)
}

async fn publisher_picture(
    State(models): State<Shared>,
    Path((server, owner)): Path<(String, String)>,
) -> Response {
    if !publisher_named(&owner) {
        return refused(
            ErrorCode::Invalid,
            format!("\"{owner}\" names no publisher"),
        );
    }
    match models.registry.publisher_picture(&server, &owner).await {
        Ok(Some((bytes, media))) => Response::builder()
            .header(header::CONTENT_TYPE, media)
            .header(header::CACHE_CONTROL, "max-age=86400")
            .body(Body::from(bytes))
            .unwrap_or_default(),
        Ok(None) => refused(
            ErrorCode::NotFound,
            format!("no picture of the publisher {owner} is known"),
        ),
        Err(words) => refused(ErrorCode::Unavailable, words),
    }
}

/// A fault no route foresaw, answered in words and logged.
fn failed(models: &Models, method: &Method, uri: &Uri, message: String) -> Response {
    models.log.write(
        "http",
        LogLevel::Error,
        &format!("{method} {}: {message}", uri.path()),
    );
    fault(message)
}

/// A registry change that did not happen, as its route answers it.
fn unchanged(models: &Models, method: &Method, uri: &Uri, error: Error) -> Response {
    match error {
        Error::Refused(words) => refused(ErrorCode::Invalid, words),
        Error::Failed(words) => failed(models, method, uri, words),
    }
}

/// The priority of a caller's request: a view's as its host states it
/// from a press or a key inside the view, and a person's own surface's
/// always interactive.
fn priority_of(caller: &Caller, body: &Value) -> Priority {
    match (&caller.view, named(body, "priority")) {
        (Some(_), Some("interactive")) | (None, _) => Priority::Interactive,
        (Some(_), _) => Priority::Batch,
    }
}

/// A string field that is set.
fn named<'a>(body: &'a Value, field: &str) -> Option<&'a str> {
    body.get(field)
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
}

/// A card field: an id, or null to clear; none when it is neither.
fn card_of(body: &Value) -> Option<Option<&str>> {
    match body.get("card") {
        Some(Value::Null) => Some(None),
        Some(Value::String(card)) => Some(Some(card)),
        _ => None,
    }
}

/// Relays one answer of the Server's plane as it came.
fn relayed(res: Answer) -> Response {
    let status = StatusCode::from_u16(res.status).unwrap_or(StatusCode::BAD_GATEWAY);
    let kind = res
        .content_type
        .unwrap_or_else(|| HeaderValue::from_static("application/json"));
    let mut response = Response::new(Body::new(res.body));
    *response.status_mut() = status;
    response.headers_mut().insert(header::CONTENT_TYPE, kind);
    response
}

/// What a request to this computer's Server answers when it does not.
fn unanswered() -> Response {
    refused(
        ErrorCode::Unavailable,
        "the Server on this computer does not answer",
    )
}

/// One request to this computer's Server, relayed; one that does not
/// answer is refused in words.
async fn from_server(models: &Models, method: &Method, uri: &Uri, call: Call<'_>) -> Response {
    let local = match models.registry.local() {
        Ok(local) => local,
        Err(words) => return failed(models, method, uri, words),
    };
    match send(&local, call).await {
        Ok(res) => relayed(res),
        Err(_) => unanswered(),
    }
}

async fn list(State(models): State<Shared>) -> Response {
    Json(models.registry.models(&models.apps.enabled())).into_response()
}

/// The cards of the kind, the task and the state the query names, usable
/// ones where it names no state, that the caller's app may run a request
/// on or install, and the app's choice of each kind: a view's own app,
/// else the app the query names.
async fn cards(
    State(models): State<Shared>,
    Extension(caller): Extension<Caller>,
    Query(query): Query<HashMap<String, String>>,
) -> Response {
    let app = match &caller.view {
        Some(view) => Some(view.app.as_str()),
        None => query.get("app").map(String::as_str),
    };
    let Some(app) = app.filter(|app| !app.is_empty()) else {
        return refused(ErrorCode::Invalid, "app is required");
    };
    let kind = query.get("kind").map(String::as_str);
    if kind.is_some_and(|kind| ModelKind::parse(kind).is_none()) {
        return refused(ErrorCode::Invalid, "kind is a kind word");
    }
    let state = match query.get("state") {
        None => CardState::Ready,
        Some(state) => match crate::state_of(state) {
            Some(state) => state,
            None => {
                return refused(
                    ErrorCode::Invalid,
                    "state is ready, absent, downloading or unavailable",
                );
            }
        },
    };
    match models.list(app, kind, query.get("task").map(String::as_str), state) {
        Ok(list) => Json(list).into_response(),
        Err(words) => refused(ErrorCode::NotFound, words),
    }
}

/// This device's library as the Server itself holds it: every row in every
/// state, and the models it recommends for this computer.
async fn device(State(models): State<Shared>, method: Method, uri: Uri) -> Response {
    from_server(&models, &method, &uri, Call::get("/control/models")).await
}

/// Stops a download on this device's Server.
async fn device_cancel(
    State(models): State<Shared>,
    method: Method,
    uri: Uri,
    body: Bytes,
) -> Response {
    let body = body_of(&body);
    let Some(model) = named(&body, "model") else {
        return refused(ErrorCode::Invalid, "model is required");
    };
    let sent = json!({ "id": model });
    from_server(
        &models,
        &method,
        &uri,
        Call::post("/local/models/cancel", Some(&sent)),
    )
    .await
}

/// Deletes a model from this device's Server.
async fn device_remove(
    State(models): State<Shared>,
    method: Method,
    uri: Uri,
    Path((owner, model)): Path<(String, String)>,
) -> Response {
    let path = format!("/local/models/{owner}/{model}");
    from_server(&models, &method, &uri, Call::delete(&path)).await
}

/// One model's settings on this device's Server.
async fn device_settings(
    State(models): State<Shared>,
    method: Method,
    uri: Uri,
    Path((owner, model)): Path<(String, String)>,
) -> Response {
    let path = format!("/local/models/{owner}/{model}/settings");
    from_server(&models, &method, &uri, Call::get(&path)).await
}

/// Replaces one model's settings on this device's Server.
async fn device_settings_put(
    State(models): State<Shared>,
    method: Method,
    uri: Uri,
    Path((owner, model)): Path<(String, String)>,
    body: Bytes,
) -> Response {
    let path = format!("/local/models/{owner}/{model}/settings");
    let body = body_of(&body);
    from_server(&models, &method, &uri, Call::put(&path, &body)).await
}

/// The usage data of this device's Server: its Share usage data switch,
/// its id, its events not sent yet and the last ones sent, the weekly
/// report it sends next and every one it sent.
async fn telemetry(State(models): State<Shared>, method: Method, uri: Uri) -> Response {
    from_server(&models, &method, &uri, Call::get("/local/telemetry")).await
}

async fn sharing(State(models): State<Shared>, method: Method, uri: Uri, body: Bytes) -> Response {
    let Some(on) = body_of(&body).get("on").and_then(Value::as_bool) else {
        return refused(ErrorCode::Invalid, "on is true or false");
    };
    let body = json!({ "on": on });
    from_server(
        &models,
        &method,
        &uri,
        Call::put("/local/telemetry/sharing", &body),
    )
    .await
}

/// Tells this device's Server the installation id of the desktop client,
/// which its usage events then carry.
async fn installation(
    State(models): State<Shared>,
    method: Method,
    uri: Uri,
    body: Bytes,
) -> Response {
    let Some(id) = named(&body_of(&body), "installationId").map(str::to_owned) else {
        return refused(ErrorCode::Invalid, "installationId is required");
    };
    let body = json!({ "installationId": id });
    from_server(
        &models,
        &method,
        &uri,
        Call::put("/local/telemetry/installation", &body),
    )
    .await
}

async fn set_role(
    State(models): State<Shared>,
    method: Method,
    uri: Uri,
    Path(kind): Path<String>,
    body: Bytes,
) -> Response {
    if !is_role(&kind) {
        return refused(ErrorCode::Invalid, format!("no role \"{kind}\""));
    }
    let body = body_of(&body);
    let Some(card) = card_of(&body) else {
        return refused(ErrorCode::Invalid, "card is an id or null");
    };
    match models.registry.set_role(&kind, card) {
        Ok(roles) => Json(roles).into_response(),
        Err(error) => unchanged(&models, &method, &uri, error),
    }
}

async fn app_languages(State(models): State<Shared>, Path(app): Path<String>) -> Response {
    Json(AppLanguages {
        languages: models.registry.app_languages(&app),
    })
    .into_response()
}

async fn set_app_languages(
    State(models): State<Shared>,
    method: Method,
    uri: Uri,
    Path(app): Path<String>,
    body: Bytes,
) -> Response {
    let Ok(AppLanguages { languages }) = serde_json::from_slice(&body) else {
        return refused(ErrorCode::Invalid, "languages is a list of language codes");
    };
    let code = |word: &String| {
        (2..=12).contains(&word.len())
            && word.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
    };
    if languages.len() > 40 || !languages.iter().all(code) {
        return refused(ErrorCode::Invalid, "languages is a list of language codes");
    }
    match models.registry.set_app_languages(&app, languages.clone()) {
        Ok(()) => Json(AppLanguages { languages }).into_response(),
        Err(error) => unchanged(&models, &method, &uri, error),
    }
}

async fn set_app_card(
    State(models): State<Shared>,
    method: Method,
    uri: Uri,
    Path((app, kind)): Path<(String, String)>,
    body: Bytes,
) -> Response {
    let Some(model) = ModelKind::parse(&kind) else {
        return refused(ErrorCode::Invalid, format!("no kind \"{kind}\""));
    };
    let body = body_of(&body);
    let Some(card) = card_of(&body) else {
        return refused(ErrorCode::Invalid, "card is an id or null");
    };
    match models.registry.set_app_card(&app, &model, card) {
        Ok(apps) => {
            models.registry.tell_chosen(&app, &model);
            Json(apps).into_response()
        }
        Err(error) => unchanged(&models, &method, &uri, error),
    }
}

/// A download is the person's own act on a surface that holds full
/// authority; progress arrives on the `model.residency` frame.
async fn pull(State(models): State<Shared>, body: Bytes) -> Response {
    let body = body_of(&body);
    let Some(card) = named(&body, "card") else {
        return refused(ErrorCode::Invalid, "card is required");
    };
    match models.registry.pull(card).await {
        Err(_) => unanswered(),
        Ok(Err(words)) => refused(ErrorCode::Refused, words),
        Ok(Ok(res)) => relayed(res),
    }
}

/// The models this computer asked its paired Servers to install, as their
/// plans stand.
async fn installs(State(models): State<Shared>) -> Response {
    Json(models.registry.installs().await).into_response()
}

/// Every Hearthscale Server this computer names, with whether it serves.
async fn servers(State(models): State<Shared>) -> Response {
    Json(models.servers()).into_response()
}

fn window_only(caller: &Caller) -> Option<Response> {
    let window =
        caller.view.is_none() && caller.attachment.commands && caller.attachment.peer.is_none();
    (!window).then(|| refused(ErrorCode::Scope, "only the window manages a Server"))
}

async fn managed(State(models): State<Shared>, Extension(caller): Extension<Caller>) -> Response {
    if let Some(refusal) = window_only(&caller) {
        return refusal;
    }
    Json(models.registry.managed().await).into_response()
}

#[derive(Deserialize)]
struct ManagePath {
    server: String,
}

async fn manage(
    State(models): State<Shared>,
    Extension(caller): Extension<Caller>,
    Path(named): Path<ManagePath>,
    method: Method,
    uri: Uri,
    headers: axum::http::HeaderMap,
    body: Body,
) -> Response {
    if let Some(refusal) = window_only(&caller) {
        return refusal;
    }
    let endpoint = match models.registry.remote_server(&named.server) {
        Ok(endpoint) => endpoint,
        Err(words) => return refused(ErrorCode::Unavailable, words),
    };
    let Some(rest) = uri.path().splitn(5, '/').nth(4) else {
        return refused(ErrorCode::Invalid, "the path names no route of the Server");
    };
    let path = match uri.query() {
        Some(query) => format!("/{rest}?{query}"),
        None => format!("/{rest}"),
    };
    let media_type = headers
        .get(header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok());
    let call = Call {
        method,
        path: &path,
        body: Some(Payload::Stream {
            body: net::http::Body::streamed(body),
            media_type,
        }),
        cancel: None,
        deadline: None,
    };
    match send(&endpoint, call).await {
        Ok(answer) => relayed(answer),
        Err(e) => refused(ErrorCode::Unavailable, e.message),
    }
}

/// The Server a Discover route names; the routes a view reaches also
/// answer under its prefix, whose own parameter is beside it.
#[derive(Deserialize)]
struct NamedServer {
    server: String,
}

/// The Server and the repository a Discover route names.
#[derive(Deserialize)]
struct NamedRepository {
    server: String,
    owner: String,
    repo: String,
}

/// A search of a Hearthscale Server's Discover, answered as that Server
/// answers it.
async fn discover(
    State(models): State<Shared>,
    Path(named): Path<NamedServer>,
    Query(query): Query<serde_json::Map<String, Value>>,
) -> Response {
    let search: HubSearch = match serde_json::from_value(Value::Object(query)) {
        Ok(search) => search,
        Err(e) => return refused(ErrorCode::Invalid, format!("the search: {e}")),
    };
    match models.discover(&named.server, &search).await {
        Ok(found) => Json(found).into_response(),
        Err(words) => refused(ErrorCode::Refused, words),
    }
}

/// One repository as a Hearthscale Server's Discover lists its files.
async fn discover_repo(
    State(models): State<Shared>,
    Path(named): Path<NamedRepository>,
) -> Response {
    let repo = format!("{}/{}", named.owner, named.repo);
    match models.repository(&named.server, &repo).await {
        Ok(listing) => Json(listing).into_response(),
        Err(words) => refused(ErrorCode::Refused, words),
    }
}

/// The completion body a caller sent, checked, with only the fields a
/// request carries; or the refusal in words.
pub fn completion_of(body: &Value) -> Result<Value, String> {
    let messages = body.get("messages").and_then(Value::as_array);
    if messages.is_none_or(|m| m.is_empty()) {
        return Err("messages is required".into());
    }
    if let Some(format) = body.get("format") {
        let object = |v: &Value| matches!(v, Value::Object(_) | Value::Array(_) | Value::Null);
        let schema = format.get("schema");
        if !truthy(Some(format)) || !object(format) || !schema.is_some_and(object) {
            return Err("format names a schema".into());
        }
    }
    let untrusted = messages
        .into_iter()
        .flatten()
        .filter_map(|message| message.get("content").and_then(Value::as_array))
        .flatten()
        .filter(|part| part.get("type").and_then(Value::as_str) == Some("untrusted"));
    for part in untrusted {
        if !(part.get("text").is_some_and(Value::is_string)
            && part.get("source").is_some_and(Value::is_string))
        {
            return Err("an untrusted part has a text and a source".into());
        }
    }
    let mut request = serde_json::Map::new();
    request.insert("messages".into(), body["messages"].clone());
    for field in [
        "tools",
        "format",
        "sampling",
        "reasoning",
        "repeatable",
        "context",
    ] {
        if truthy(body.get(field)) {
            request.insert(field.into(), body[field].clone());
        }
    }
    if let Some(options) = body.get("options").filter(|o| !o.is_null()) {
        let options = options_of(options)?;
        if options.grammar.is_some() && request.contains_key("format") {
            return Err("a request names a format or a grammar, not both".into());
        }
        request.insert(
            "options".into(),
            serde_json::to_value(options).map_err(|e| e.to_string())?,
        );
    }
    Ok(Value::Object(request))
}

/// A request's completion options, checked; or the refusal in words.
fn options_of(options: &Value) -> Result<CompletionOptions, String> {
    let options: CompletionOptions =
        serde_json::from_value(options.clone()).map_err(|e| format!("options: {e}"))?;
    if options.top_logprobs.is_some_and(|n| n > 20) {
        return Err("options.topLogprobs is 0 to 20".into());
    }
    if options.top_logprobs.is_some() && options.logprobs != Some(true) {
        return Err("options.topLogprobs comes with options.logprobs".into());
    }
    if options.min_p.is_some_and(|p| !(0.0..=1.0).contains(&p.0)) {
        return Err("options.minP is 0 to 1".into());
    }
    if options.grammar.as_deref().is_some_and(str::is_empty) {
        return Err("options.grammar is a GBNF grammar".into());
    }
    if options
        .stop
        .as_ref()
        .is_some_and(|stop| stop.is_empty() || stop.iter().any(String::is_empty))
    {
        return Err("options.stop names at least one text, none of them empty".into());
    }
    Ok(options)
}

/// Why a card does not run a checked request, in words: the options it
/// names that the card's provider does not read; none when it reads them
/// all.
pub fn options_refusal(card: &ModelCard, request: &Value) -> Option<String> {
    let named = request.get("options")?.as_object()?;
    let takes: Vec<String> = card
        .options
        .iter()
        .flatten()
        .filter_map(|option| Some(serde_json::to_value(option).ok()?.as_str()?.to_string()))
        .collect();
    let refused: Vec<String> = named
        .keys()
        .filter(|k| !takes.contains(k))
        .cloned()
        .collect();
    if refused.is_empty() {
        return None;
    }
    let takes = if takes.is_empty() {
        "none of them".to_string()
    } else {
        listed(&takes, "and")
    };
    Some(format!(
        "{} does not take {}; of the completion options it takes {takes}",
        card.label,
        listed(&refused, "or"),
    ))
}

/// The assets the image parts of a checked completion request name.
pub fn pictures_of(request: &Value) -> Vec<&str> {
    request
        .get("messages")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|message| message.get("content").and_then(Value::as_array))
        .flatten()
        .filter(|part| part.get("type").and_then(Value::as_str) != Some("text"))
        .filter_map(|part| part.get("asset").and_then(Value::as_str))
        .collect()
}

fn frame(event: &impl Serialize) -> Bytes {
    let data = serde_json::to_string(event).unwrap_or_default();
    Bytes::from(format!("data: {data}\n\n"))
}

/// Frames as a server-sent event stream.
fn events_of(frames: impl futures_util::Stream<Item = Bytes> + Send + 'static) -> Response {
    let stream = frames.map(Ok::<_, Infallible>);
    Response::builder()
        .header(header::CONTENT_TYPE, "text/event-stream")
        .header(header::CACHE_CONTROL, "no-cache")
        .header(header::CONNECTION, "keep-alive")
        .body(Body::from_stream(stream.boxed()))
        .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())
}

/// One completion on the usable chat card the caller names, else on the
/// app's chosen chat card or the chat role; a view completes for its own
/// app only.
async fn complete(
    State(models): State<Shared>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Response {
    let body = body_of(&body);
    let request = match completion_of(&body) {
        Ok(request) => request,
        Err(words) => return refused(ErrorCode::Invalid, words),
    };
    // A view reads only what its app or the app's sessions hold.
    if let Some(view) = &caller.view
        && pictures_of(&request)
            .into_iter()
            .any(|id| !store::assets::app_holds(&models.assets, &models.store, &view.app, id))
    {
        return refused(ErrorCode::NotFound, "no such asset");
    }
    let model = body.get("model").and_then(Value::as_str);
    let card = models
        .registry
        .card_named(app_of(&caller, &body), CHAT, model);
    let card = match card {
        Ok(card) => card,
        Err(words) => return refused(ErrorCode::Unavailable, words),
    };
    if let Some(words) = options_refusal(&card, &request) {
        return refused(ErrorCode::Invalid, words);
    }
    let (tx, rx) = mpsc::channel::<CompletionDelta>(64);
    let cancel = CancellationToken::new();
    let hung_up = cancel.clone().drop_guard();
    let registry = models.registry.clone();
    let priority = priority_of(&caller, &body);
    tokio::spawn(async move {
        let completed = registry
            .complete(
                &card.provider,
                model_of(&card),
                &request,
                &cancel,
                &tx,
                None,
                priority,
            )
            .await;
        if let Err(failed) = completed {
            let _ = tx
                .send(CompletionDelta::Done {
                    done: True,
                    tool_calls: None,
                    usage: None,
                    stop: CompletionStop::Error,
                    error: Some(failed.message()),
                })
                .await;
        }
    });
    events_of(futures_util::stream::unfold(
        (rx, hung_up),
        |(mut rx, hung_up)| async move {
            let delta = rx.recv().await?;
            Some((frame(&delta), (rx, hung_up)))
        },
    ))
}

async fn providers(State(models): State<Shared>) -> Response {
    models.registry.discover().await;
    Json(models.registry.statuses()).into_response()
}

/// The Servers this computer's network answers for, by mDNS; refused
/// with the reason when the listener did not start.
async fn nearby(State(models): State<Shared>) -> Response {
    match &models.nearby {
        Ok(nearby) => Json(nearby.servers()).into_response(),
        Err(words) => refused(ErrorCode::Unavailable, words.clone()),
    }
}

async fn create(State(models): State<Shared>, method: Method, uri: Uri, body: Bytes) -> Response {
    let body = body_of(&body);
    match models.registry.create(&body).await {
        Ok(made) => {
            let status = if truthy(body.get("remote")) {
                // The first dial raises the request under the bare key only.
                let asking = models.clone();
                let id = made.id.clone();
                tokio::spawn(async move {
                    let _ = asking.registry.ask(&id).await;
                });
                StatusCode::ACCEPTED
            } else {
                StatusCode::CREATED
            };
            (status, Json(made)).into_response()
        }
        Err(error) => unchanged(&models, &method, &uri, error),
    }
}

async fn update(
    State(models): State<Shared>,
    method: Method,
    uri: Uri,
    Path(id): Path<String>,
    body: Bytes,
) -> Response {
    match models.registry.update(&id, &body_of(&body)).await {
        Ok(edited) => Json(edited).into_response(),
        Err(error) => unchanged(&models, &method, &uri, error),
    }
}

async fn remove(
    State(models): State<Shared>,
    method: Method,
    uri: Uri,
    Path(id): Path<String>,
) -> Response {
    match models.registry.remove(&id).await {
        Ok(()) => Json(json!({ "removed": id })).into_response(),
        Err(error) => unchanged(&models, &method, &uri, error),
    }
}

async fn ask(
    State(models): State<Shared>,
    method: Method,
    uri: Uri,
    Path(id): Path<String>,
) -> Response {
    match models.registry.ask(&id).await {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(error) => unchanged(&models, &method, &uri, error),
    }
}

async fn check(State(models): State<Shared>, Path(id): Path<String>) -> Response {
    match models.registry.check(&id).await {
        Some(found) => Json(found).into_response(),
        None => refused(ErrorCode::NotFound, format!("no provider \"{id}\"")),
    }
}

async fn submit(
    State(models): State<Shared>,
    Extension(caller): Extension<Caller>,
    method: Method,
    uri: Uri,
    body: Bytes,
) -> Response {
    let body = body_of(&body);
    let Some(kind) = body
        .get("kind")
        .and_then(Value::as_str)
        .and_then(ModelKind::parse)
    else {
        return refused(ErrorCode::Invalid, "kind is a kind word");
    };
    let Some(input) = body.get("input").and_then(Value::as_object) else {
        return refused(ErrorCode::Invalid, "input is an object");
    };
    let model = match body.get("model") {
        None => None,
        Some(Value::String(model)) => Some(model.as_str()),
        Some(_) => return refused(ErrorCode::Invalid, "model is a card id"),
    };
    if body.get("save").is_some() {
        return refused(
            ErrorCode::Invalid,
            "save names a mount of an app's backend; this request keeps its outputs as assets",
        );
    }
    let Some(app) = app_of(&caller, &body) else {
        return refused(ErrorCode::Invalid, "app is required");
    };
    let session = named(&body, "session");
    if let Some(session) = session {
        match models.store.summary(session) {
            Ok(Some(summary)) => {
                if let Err(refusal) = caller.own_app(&summary.app) {
                    return refused(refusal.code, refusal.message);
                }
            }
            Ok(None) => return refused(ErrorCode::NotFound, "no such session"),
            Err(e) => return failed(&models, &method, &uri, e.to_string()),
        }
    }
    let order = JobOrder {
        kind,
        input: input.clone(),
        model,
        save: None,
        app,
        session,
        call: None,
        priority: priority_of(&caller, &body),
    };
    match models.submit_job(order) {
        Ok(job) => (StatusCode::ACCEPTED, Json(job)).into_response(),
        Err(JobRefusal::Unavailable(words)) => refused(ErrorCode::Unavailable, words),
        Err(JobRefusal::Invalid(words)) => refused(ErrorCode::Invalid, words),
    }
}

/// Opens a dictation on the transcription card of the caller's app.
async fn dictate(
    State(models): State<Shared>,
    Extension(caller): Extension<Caller>,
    Json(body): Json<Value>,
) -> Response {
    let Some(app) = app_of(&caller, &body) else {
        return refused(ErrorCode::Invalid, "app is required");
    };
    let language = named(&body, "language").map(String::from);
    match models.dictate(app, language).await {
        Ok(opened) => Json(opened).into_response(),
        Err(words) => refused(ErrorCode::Unavailable, words),
    }
}

/// A part of a dictation's sound: the body is 16 kHz mono 16-bit PCM.
async fn dictation_sound(
    State(models): State<Shared>,
    Path(Named { id }): Path<Named>,
    body: Bytes,
) -> Response {
    if !body.len().is_multiple_of(2) {
        return refused(ErrorCode::Invalid, "the sound is 16-bit samples");
    }
    match models.dictation_sound(&id, &body).await {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(words) => refused(ErrorCode::Unavailable, words),
    }
}

/// Ends a dictation's sound; its last words and `done` follow on its
/// events.
async fn dictation_end(State(models): State<Shared>, Path(Named { id }): Path<Named>) -> Response {
    match models.dictation_end(&id).await {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(words) => refused(ErrorCode::Unavailable, words),
    }
}

/// What a dictation hears, as server-sent events of `partial`,
/// `segment`, `error` and, last, `done`.
async fn dictation_events(
    State(models): State<Shared>,
    Path(Named { id }): Path<Named>,
) -> Response {
    let reader = match models.dictation_reader(&id) {
        Ok(reader) => reader,
        Err(words) => return refused(ErrorCode::NotFound, words),
    };
    events_of(futures_util::stream::unfold(
        reader,
        |mut reader| async move {
            let event = reader.next().await?;
            Some((frame(&event), reader))
        },
    ))
}

async fn dictation_close(
    State(models): State<Shared>,
    Path(Named { id }): Path<Named>,
) -> Response {
    if models.dictation_close(&id) {
        StatusCode::NO_CONTENT.into_response()
    } else {
        refused(ErrorCode::NotFound, format!("no dictation {id} is open"))
    }
}

async fn job(
    State(models): State<Shared>,
    Extension(caller): Extension<Caller>,
    Path(Named { id }): Path<Named>,
) -> Response {
    let Some(job) = models.jobs.get(&id) else {
        return refused(ErrorCode::NotFound, "no such job");
    };
    match caller.own_app(&job.app) {
        Ok(()) => Json(job).into_response(),
        Err(refusal) => refused(refusal.code, refusal.message),
    }
}

async fn cancel(
    State(models): State<Shared>,
    Extension(caller): Extension<Caller>,
    Path(Named { id }): Path<Named>,
) -> Response {
    let Some(job) = models.jobs.get(&id) else {
        return refused(ErrorCode::NotFound, "no such job");
    };
    if let Err(refusal) = caller.own_app(&job.app) {
        return refused(refusal.code, refusal.message);
    }
    match models.jobs.cancel(&id) {
        Some(job) => Json(job).into_response(),
        None => refused(ErrorCode::NotFound, "no such job"),
    }
}
