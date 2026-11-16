//! The model API: a loopback port of its own, `MODEL_API_PORT`, for the
//! programs a person starts outside Hearthscale, such as a coding tool.
//! It is off until the person turns it on; the switch is kept in
//! `model-api.json`, and the token every request carries in the
//! platform's keychain, minted at the first turn-on. It serves the chat
//! models of the Hearthscale Servers this device uses, its own and each
//! one it reaches over iroh, and inference alone: `GET /v1/models` lists
//! them, and a chat completion, a message, a token count or a response
//! goes to the Server of the model it names, with that model's id on the
//! Server in place of the id it named and every other byte as it came,
//! and comes back as the Server answered it. The port is held from every
//! fenced process and app while it listens.

use std::collections::{HashMap, HashSet};
use std::net::Ipv4Addr;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use authority::http::{body_of, fault, foreign_host, refused};
use authority::principals::bearer_of;
use authority::secrets::KeychainStore;
use axum::Router;
use axum::body::Bytes;
use axum::extract::{DefaultBodyLimit, Query, Request, State};
use axum::http::{HeaderMap, Method, StatusCode, Uri, header};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use contract::model_api::{CodingTool, ModelApiLaunch, ModelApiModel, ModelApiState, ModelApiTool};
use contract::models::ModelEvent;
use contract::surface::ErrorCode;
use fence::hosts::Served;
use indexmap::IndexMap;
use ports::{Log, LogLevel};
use serde::{Deserialize, Serialize};
use serde_json::value::RawValue;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tokio::net::TcpListener;
use tokio_util::sync::CancellationToken;
use toolkit::files::atomic_write;
use toolkit::ids::random_hex;
use toolkit::locked;

use crate::openai::{Call, Endpoint, Payload, send};
use crate::registry::{Emit, Registry};
use crate::routes::relayed;

/// The model API's port on the loopback interface. It never moves, so a
/// program set up once keeps reaching it.
pub const MODEL_API_PORT: u16 = 7286;

/// The file of the data root that keeps the switch.
const SWITCH_FILE: &str = "model-api.json";

/// The account of the token in the platform's keychain.
const TOKEN_ACCOUNT: &str = "model-api-token";

/// The routes a request reaches the Servers by, each under the same path
/// on the Server.
const FORWARDED: [&str; 4] = [
    "/v1/chat/completions",
    "/v1/messages",
    "/v1/messages/count_tokens",
    "/v1/responses",
];

/// Where a request that names a model goes: its Server's endpoint, the
/// model's id on that Server, and the words of a Server that does not
/// answer, which name its device.
pub(crate) struct Serving {
    pub endpoint: Endpoint,
    pub model: String,
    pub away: String,
}

/// Why a request that names a model goes nowhere, in words: no Server
/// this device uses serves the model, or its Server does not answer.
pub(crate) enum Unserved {
    Unknown(String),
    Away(String),
}

/// A model the model API names, as the registry reads it: its card, its
/// name, its device's name, whether that device is this one, whether it
/// serves now, and the tokens one request may hold.
pub(crate) struct ApiModel {
    pub card: String,
    pub name: String,
    pub device: String,
    pub here: bool,
    pub ready: bool,
    pub context_tokens: Option<u64>,
}

/// Words as an id: lower case, with each run of white space one hyphen.
fn readable(words: &str) -> String {
    words
        .split_whitespace()
        .collect::<Vec<_>>()
        .join("-")
        .to_lowercase()
}

/// Each model with the id the model API names it by: its name readable,
/// then, for a model on another device, `@` and that device's name
/// readable. Where models come to the same id, the one whose card id sorts
/// first keeps it, and each next one takes `-2`, `-3` and on before its
/// `@`, past every id another model holds, so the same models keep the
/// same ids.
fn named(models: Vec<ApiModel>) -> Vec<(String, ApiModel)> {
    let parts: Vec<(String, String)> = models
        .iter()
        .map(|model| {
            let at = if model.here {
                String::new()
            } else {
                format!("@{}", readable(&model.device))
            };
            (readable(&model.name), at)
        })
        .collect();
    let bases: Vec<String> = parts
        .iter()
        .map(|(name, at)| format!("{name}{at}"))
        .collect();
    let mut counts: HashMap<&str, usize> = HashMap::new();
    for base in &bases {
        *counts.entry(base).or_default() += 1;
    }
    let mut taken: HashSet<String> = bases
        .iter()
        .filter(|base| counts[base.as_str()] == 1)
        .cloned()
        .collect();
    let mut ids: Vec<String> = bases
        .iter()
        .map(|base| match counts[base.as_str()] {
            1 => base.clone(),
            _ => String::new(),
        })
        .collect();
    let mut clashing: Vec<usize> = (0..models.len()).filter(|at| ids[*at].is_empty()).collect();
    clashing.sort_by(|a, b| models[*a].card.cmp(&models[*b].card));
    for at in clashing {
        let (name, device) = &parts[at];
        let id = (1..)
            .map(|n| match n {
                1 => bases[at].clone(),
                n => format!("{name}-{n}{device}"),
            })
            .find(|id| !taken.contains(id))
            .expect("some number is free");
        taken.insert(id.clone());
        ids[at] = id;
    }
    ids.into_iter().zip(models).collect()
}

/// The program of a coding tool on this device's path, or none.
pub fn tool_program(tool: CodingTool) -> Option<PathBuf> {
    which::which(tool.program()).ok()
}

/// `model-api.json`: the one switch.
#[derive(Serialize, Deserialize)]
struct Switch {
    on: bool,
}

/// The switch as the file keeps it, off before the person first turns it
/// on.
fn read_switch(file: &Path) -> Result<bool, String> {
    match std::fs::read(file) {
        Ok(bytes) => serde_json::from_slice::<Switch>(&bytes)
            .map(|switch| switch.on)
            .map_err(|e| format!("{} does not parse: {e}", file.display())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(e) => Err(format!("{} cannot be read: {e}", file.display())),
    }
}

/// The port while it listens: dropping it stops taking connections, lets
/// each request under way end, and gives the port back to the fence.
struct Listening {
    closing: CancellationToken,
    _served: Served,
}

impl Drop for Listening {
    fn drop(&mut self) {
        self.closing.cancel();
    }
}

/// The switch and the port that listens while it is on.
struct Control {
    on: bool,
    listening: Option<Listening>,
    /// Why the port does not listen as the switch says.
    problem: Option<String>,
}

pub(crate) struct ModelApi {
    registry: Arc<Registry>,
    secrets: Arc<KeychainStore>,
    switch: PathBuf,
    log: Arc<dyn Log>,
    emit: Emit,
    control: tokio::sync::Mutex<Control>,
    /// The token a request must carry; none before the first turn-on.
    token: Mutex<Option<String>>,
}

type Shared = Arc<ModelApi>;

impl ModelApi {
    /// Reads the switch and the token, and opens the port when the switch
    /// is on. A switch file that cannot be read keeps the model API off,
    /// and a port that does not open keeps the switch on; the state says
    /// why either way.
    pub async fn start(
        registry: Arc<Registry>,
        secrets: Arc<KeychainStore>,
        data_root: &Path,
        log: Arc<dyn Log>,
        emit: Emit,
    ) -> Arc<ModelApi> {
        let switch = data_root.join(SWITCH_FILE);
        let (on, problem) = match read_switch(&switch) {
            Ok(on) => (on, None),
            Err(words) => {
                let words = format!("{words}; the model API stays off");
                log.write("model-api", LogLevel::Error, &words);
                (false, Some(words))
            }
        };
        let token = secrets.get(TOKEN_ACCOUNT).ok().flatten();
        let api = Arc::new(ModelApi {
            registry,
            secrets,
            switch,
            log,
            emit,
            control: tokio::sync::Mutex::new(Control {
                on,
                listening: None,
                problem,
            }),
            token: Mutex::new(token),
        });
        if on {
            let mut control = api.control.lock().await;
            api.listen(&mut control).await;
        }
        api
    }

    /// Opens the port, minting the token first where there is none; what
    /// stops it is the control's problem.
    async fn listen(self: &Arc<Self>, control: &mut Control) {
        let opened = match self.token_or_mint() {
            Ok(()) => self.open().await,
            Err(words) => Err(words),
        };
        match opened {
            Ok(listening) => {
                control.listening = Some(listening);
                control.problem = None;
            }
            Err(words) => {
                self.log.write("model-api", LogLevel::Warn, &words);
                control.problem = Some(words);
            }
        }
    }

    /// Mints and keeps the token where the keychain holds none.
    fn token_or_mint(&self) -> Result<(), String> {
        if locked(&self.token).is_some() {
            return Ok(());
        }
        self.mint()
    }

    /// A new token in the keychain, in place of the one before.
    fn mint(&self) -> Result<(), String> {
        let token = random_hex(32);
        self.secrets
            .set(TOKEN_ACCOUNT, &token)
            .map_err(|e| format!("the keychain did not keep the token: {e}"))?;
        *locked(&self.token) = Some(token);
        Ok(())
    }

    /// Binds the port and serves it until the listening ends.
    async fn open(self: &Arc<Self>) -> Result<Listening, String> {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, MODEL_API_PORT))
            .await
            .map_err(|e| match e.kind() {
                std::io::ErrorKind::AddrInUse => {
                    format!("Another program uses port {MODEL_API_PORT}.")
                }
                _ => format!("Port {MODEL_API_PORT} cannot be opened: {e}"),
            })?;
        let served = Served::hold(MODEL_API_PORT);
        let closing = CancellationToken::new();
        let until = closing.clone();
        let router = routes(self.clone());
        tokio::spawn(async move {
            let _ = axum::serve(listener, router)
                .with_graceful_shutdown(async move { until.cancelled().await })
                .await;
        });
        Ok(Listening {
            closing,
            _served: served,
        })
    }

    /// Every model the model API names, with its id there.
    fn named(&self) -> Vec<(String, ApiModel)> {
        named(self.registry.api_models())
    }

    /// The models the model API serves now, in catalogue order.
    fn served(&self) -> Vec<ModelApiModel> {
        self.named()
            .into_iter()
            .filter(|(_, model)| model.ready)
            .map(|(id, model)| ModelApiModel {
                id,
                name: model.name,
                device: model.device,
                context_tokens: model.context_tokens,
            })
            .collect()
    }

    pub async fn state(&self) -> ModelApiState {
        let control = self.control.lock().await;
        ModelApiState {
            on: control.on,
            address: format!("http://127.0.0.1:{MODEL_API_PORT}"),
            problem: control.problem.clone(),
            token: locked(&self.token).clone(),
            models: self.served(),
            tools: CodingTool::ALL
                .into_iter()
                .map(|tool| ModelApiTool {
                    tool,
                    installed: tool_program(tool).is_some(),
                })
                .collect(),
        }
    }

    /// Turns the model API on or off and keeps the switch: on opens the
    /// port, or tries again where it did not open; off closes it. A switch
    /// the file did not keep is answered in words after.
    pub async fn set_on(self: &Arc<Self>, on: bool) -> Result<(), String> {
        let mut control = self.control.lock().await;
        if on && control.listening.is_none() {
            self.listen(&mut control).await;
        }
        if !on {
            control.listening = None;
            control.problem = None;
        }
        control.on = on;
        drop(control);
        (self.emit)(ModelEvent::ApiChanged);
        let text = serde_json::to_string_pretty(&Switch { on }).map_err(|e| e.to_string())?;
        atomic_write(&self.switch, format!("{text}\n").as_bytes())
            .map_err(|e| format!("{}: {e}", self.switch.display()))
    }

    /// Replaces the token: a request with the one before is refused from
    /// now on.
    pub fn new_token(&self) -> Result<(), String> {
        self.mint()?;
        (self.emit)(ModelEvent::ApiChanged);
        Ok(())
    }

    /// Whether a request carries the token, as a bearer token or as
    /// `x-api-key`. The digests are compared, so the time a comparison
    /// takes says nothing of the token.
    fn admits(&self, headers: &HeaderMap) -> bool {
        let carried = bearer_of(
            headers
                .get(header::AUTHORIZATION)
                .and_then(|h| h.to_str().ok()),
        )
        .or_else(|| headers.get("x-api-key").and_then(|h| h.to_str().ok()));
        let held = locked(&self.token);
        match (carried, held.as_deref()) {
            (Some(carried), Some(held)) => {
                Sha256::digest(carried.as_bytes()) == Sha256::digest(held.as_bytes())
            }
            _ => false,
        }
    }

    pub async fn close(&self) {
        self.control.lock().await.listening = None;
    }
}

/// The two shapes of an answer: OpenAI's, and Anthropic's for the
/// messages routes.
#[derive(Clone, Copy)]
enum Shape {
    OpenAi,
    Anthropic,
}

impl Shape {
    fn of(path: &str) -> Shape {
        if path.starts_with("/v1/messages") {
            Shape::Anthropic
        } else {
            Shape::OpenAi
        }
    }
}

/// Why the model API refuses a request, each with its status and the
/// type and code OpenAI's errors name it by, and the type Anthropic's do.
#[derive(Clone, Copy)]
enum Refusal {
    Host,
    Token,
    Route,
    Body,
    Model,
    Away,
}

impl Refusal {
    fn status(self) -> StatusCode {
        match self {
            Refusal::Host => StatusCode::FORBIDDEN,
            Refusal::Token => StatusCode::UNAUTHORIZED,
            Refusal::Route | Refusal::Model => StatusCode::NOT_FOUND,
            Refusal::Body => StatusCode::BAD_REQUEST,
            Refusal::Away => StatusCode::SERVICE_UNAVAILABLE,
        }
    }

    fn openai(self) -> (&'static str, Option<&'static str>) {
        match self {
            Refusal::Token => ("invalid_request_error", Some("invalid_api_key")),
            Refusal::Model => ("invalid_request_error", Some("model_not_found")),
            Refusal::Away => ("server_error", None),
            Refusal::Host | Refusal::Route | Refusal::Body => ("invalid_request_error", None),
        }
    }

    fn anthropic(self) -> &'static str {
        match self {
            Refusal::Host => "permission_error",
            Refusal::Token => "authentication_error",
            Refusal::Route | Refusal::Model => "not_found_error",
            Refusal::Body => "invalid_request_error",
            Refusal::Away => "api_error",
        }
    }
}

/// A refusal in the shape of the route it answers.
fn rejected(shape: Shape, refusal: Refusal, message: &str) -> Response {
    let body = match shape {
        Shape::OpenAi => {
            let (kind, code) = refusal.openai();
            json!({ "error": { "message": message, "type": kind, "param": null, "code": code } })
        }
        Shape::Anthropic => {
            json!({ "type": "error", "error": { "type": refusal.anthropic(), "message": message } })
        }
    };
    (refusal.status(), axum::Json(body)).into_response()
}

/// The routes of the port, each request admitted by its host and its
/// token first. A request's body may be as large as its sender makes it.
fn routes(api: Shared) -> Router {
    let mut router = Router::new().route("/v1/models", get(models));
    for path in FORWARDED {
        router = router.route(path, post(forward));
    }
    router
        .fallback(unknown)
        .method_not_allowed_fallback(unknown)
        .layer(DefaultBodyLimit::disable())
        .layer(middleware::from_fn_with_state(api.clone(), admit))
        .with_state(api)
}

/// A request under a host that is not loopback, or without the token, is
/// refused before its route.
async fn admit(State(api): State<Shared>, request: Request, next: Next) -> Response {
    let shape = Shape::of(request.uri().path());
    if let Some(host) = foreign_host(request.headers()) {
        let words = format!("The model API does not answer to the host {host}.");
        return rejected(shape, Refusal::Host, &words);
    }
    if !api.admits(request.headers()) {
        return rejected(
            shape,
            Refusal::Token,
            "The request does not carry the model API's token.",
        );
    }
    next.run(request).await
}

async fn unknown(method: Method, uri: Uri) -> Response {
    let words = format!("The model API has no route {method} {}.", uri.path());
    rejected(Shape::of(uri.path()), Refusal::Route, &words)
}

/// `GET /v1/models`: OpenAI's list, each model with its name and the name
/// of its device beside its id.
async fn models(State(api): State<Shared>) -> Response {
    let data: Vec<_> = api
        .served()
        .into_iter()
        .map(|model| {
            json!({
                "id": model.id,
                "object": "model",
                "owned_by": "hearthscale",
                "name": model.name,
                "device": model.device,
            })
        })
        .collect();
    axum::Json(json!({ "object": "list", "data": data })).into_response()
}

/// A request to the Server of the model it names, under the same path,
/// its answer streamed back as the Server sends it.
async fn forward(State(api): State<Shared>, uri: Uri, body: Bytes) -> Response {
    let path = uri.path();
    let shape = Shape::of(path);
    let Ok(mut fields) = serde_json::from_slice::<IndexMap<String, Box<RawValue>>>(&body) else {
        return rejected(shape, Refusal::Body, "The body is not a JSON object.");
    };
    let named = fields
        .get("model")
        .and_then(|raw| serde_json::from_str::<String>(raw.get()).ok());
    let Some(named) = named else {
        return rejected(shape, Refusal::Body, "model is required.");
    };
    let card = api
        .named()
        .into_iter()
        .find(|(id, _)| *id == named)
        .map(|(_, model)| model.card);
    let Some(card) = card else {
        let words = format!("The model API serves no model \"{named}\".");
        return rejected(shape, Refusal::Model, &words);
    };
    let serving = match api.registry.serving(&card, &named) {
        Ok(serving) => serving,
        Err(Unserved::Unknown(words)) => return rejected(shape, Refusal::Model, &words),
        Err(Unserved::Away(words)) => return rejected(shape, Refusal::Away, &words),
    };
    let model = RawValue::from_string(json!(serving.model).to_string())
        .expect("a JSON string is a raw value");
    fields.insert("model".into(), model);
    let sent = serde_json::to_vec(&fields).expect("raw values serialise");
    let call = Call {
        method: Method::POST,
        path,
        body: Some(Payload::Stream {
            body: sent.into(),
            media_type: Some("application/json"),
        }),
        headers: Vec::new(),
        cancel: None,
        deadline: None,
    };
    match send(&serving.endpoint, call).await {
        Ok(answer) => relayed(answer),
        Err(_) => rejected(shape, Refusal::Away, &serving.away),
    }
}

/// The routes under `/model-api` a window and a command reach: the state,
/// the switch, a new token, and the command line that starts a coding tool
/// on a model.
pub(crate) fn session_routes(api: Shared) -> Router {
    Router::new()
        .route("/", get(state).put(switch))
        .route("/token", post(token))
        .route("/launch", get(launch))
        .with_state(api)
}

async fn state(State(api): State<Shared>) -> Response {
    axum::Json(api.state().await).into_response()
}

/// `PUT /model-api` with `{ "on": bool }`.
async fn switch(State(api): State<Shared>, body: Bytes) -> Response {
    let Some(on) = body_of(&body).get("on").and_then(Value::as_bool) else {
        return refused(ErrorCode::Invalid, "\"on\" is true or false");
    };
    match api.set_on(on).await {
        Ok(()) => axum::Json(api.state().await).into_response(),
        Err(why) => fault(why),
    }
}

async fn token(State(api): State<Shared>) -> Response {
    match api.new_token() {
        Ok(()) => axum::Json(api.state().await).into_response(),
        Err(why) => fault(why),
    }
}

/// `GET /model-api/launch?tool=<tool>&model=<id>`: this program by its
/// full path, with the words that start the tool on the model.
async fn launch(
    State(api): State<Shared>,
    Query(query): Query<HashMap<String, String>>,
) -> Response {
    let (Some(tool), Some(model)) = (query.get("tool"), query.get("model")) else {
        return refused(ErrorCode::Invalid, "tool and model are required");
    };
    let Some(tool) = CodingTool::named(tool) else {
        return refused(ErrorCode::Invalid, format!("no coding tool \"{tool}\""));
    };
    if !api.served().iter().any(|m| m.id == *model) {
        return refused(
            ErrorCode::NotFound,
            format!("the model API serves no model \"{model}\""),
        );
    }
    let program = match std::env::current_exe() {
        Ok(program) => program.display().to_string(),
        Err(e) => return fault(format!("this program's path is not known: {e}")),
    };
    axum::Json(ModelApiLaunch {
        program,
        args: vec![
            "launch".into(),
            tool.program().into(),
            "--model".into(),
            model.clone(),
        ],
    })
    .into_response()
}
