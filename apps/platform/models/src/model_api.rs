//! The model API: a loopback port of its own, `MODEL_API_PORT`, for the
//! programs a person starts outside Hearthscale, such as a coding tool.
//! It is off until the person turns it on; the switch is kept in
//! `model-api.json` with every id the model API gave out, and the token
//! every request carries in the platform's keychain, minted at the first
//! turn-on. It serves the chat models of the Hearthscale Servers this
//! device uses, its own and each one it reaches over iroh, and inference
//! alone: `GET /v1/models` lists them, and a chat completion, a message, a
//! token count or a response goes to the Server of the model it names,
//! with that model's id on the Server in place of the id it named and
//! every other byte as it came, and comes back as the Server answered it.
//! An id keeps naming its model for as long as the file keeps it, also
//! while its device is off. While the file cannot be read, the model API
//! stays off and gives no id. The port is held from every fenced process
//! and app while it listens.

use std::collections::HashMap;
use std::net::{Ipv4Addr, SocketAddr};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use authority::http::{body_of, fault, foreign_host, refused};
use authority::principals::bearer_of;
use authority::secrets::KeychainStore;
use axum::Router;
use axum::body::{Body, Bytes};
use axum::extract::{Query, Request, State};
use axum::http::{HeaderMap, Method, StatusCode, Uri, header};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use contract::model_api::{ModelApiLaunch, ModelApiModel, ModelApiState, ModelApiTool};
use contract::models::ModelEvent;
use contract::surface::ErrorCode;
use fence::hosts::Served;
use http_body_util::{BodyExt, LengthLimitError, Limited};
use indexmap::IndexMap;
use ports::{Log, LogLevel};
use serde::{Deserialize, Serialize};
use serde_json::value::RawValue;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::oneshot;
use tokio_util::sync::CancellationToken;
use toolkit::files::atomic_write;
use toolkit::ids::random_hex;
use toolkit::locked;

use crate::coding_tools::{CODING_TOOLS, coding_tool};
use crate::openai::{Call, Endpoint, Payload, send};
use crate::registry::{Emit, Registry};
use crate::routes::relayed;

/// The model API's port on the loopback interface. It never moves, so a
/// program set up once keeps reaching it.
pub const MODEL_API_PORT: u16 = 7286;

/// The file of the data root that keeps the switch and the ids.
const KEPT_FILE: &str = "model-api.json";

/// The largest body a request may carry: what a Server reads of one chat
/// request, its pictures in base64 among it.
const MAX_BODY: usize = 50 * 1024 * 1024;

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

/// Where a request that names a model goes: its Server's endpoint and the
/// model's id on that Server.
pub(crate) struct Serving {
    pub endpoint: Endpoint,
    pub model: String,
}

/// What the model API asks of a model's Server: a request goes to the
/// Server's address also while it does not answer, since it may be
/// reconnecting; a launch needs a Server that answers now.
pub(crate) enum Purpose {
    Request,
    Launch,
}

/// Why a request that names a model goes nowhere, in words: no Server
/// this device uses serves the model, or its Server does not answer.
pub(crate) enum Unserved {
    Unknown(String),
    Away(String),
}

/// The words of an id the model API serves no model by.
pub(crate) fn no_model(id: &str) -> Unserved {
    Unserved::Unknown(format!("The model API serves no model \"{id}\"."))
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

/// Words as an id: lower case, each run of characters other than ASCII
/// letters, digits, `.` and `_` one hyphen, with none at either end.
fn readable(words: &str) -> String {
    let mut id = String::new();
    for c in words.to_lowercase().chars() {
        if c.is_ascii_lowercase() || c.is_ascii_digit() || c == '.' || c == '_' {
            id.push(c);
        } else if !id.is_empty() && !id.ends_with('-') {
            id.push('-');
        }
    }
    id.trim_end_matches('-').to_string()
}

/// The id a model the model API names for the first time takes: its name
/// readable, then, for a model on another device, `@` and that device's
/// name readable, each made from the card's own id where its words make
/// none; `-2`, `-3` and on before the `@` where another model holds the id.
fn new_id(model: &ApiModel, given: &IndexMap<String, String>) -> String {
    let (provider, own) = model.card.split_once('/').unwrap_or(("", &model.card));
    let words = |text: &str, otherwise: &str| match readable(text) {
        id if id.is_empty() => readable(otherwise),
        id => id,
    };
    let name = words(&model.name, own);
    let at = if model.here {
        String::new()
    } else {
        format!("@{}", words(&model.device, provider))
    };
    (1..)
        .map(|n| match n {
            1 => format!("{name}{at}"),
            n => format!("{name}-{n}{at}"),
        })
        .find(|id| !given.contains_key(id))
        .expect("some number is free")
}

/// `model-api.json`: the switch, and each id the model API gave out with
/// the card it names, in the order they were given.
#[derive(Default, Serialize, Deserialize)]
struct Kept {
    on: bool,
    ids: IndexMap<String, String>,
}

/// The file as the data root keeps it: off with no ids before the person
/// first turns the model API on.
fn read_kept(file: &Path) -> Result<Kept, String> {
    let unread = |e: &dyn std::fmt::Display| {
        format!(
            "The file {} cannot be read: {e}. The model API stays off until it can read it.",
            file.display()
        )
    };
    match std::fs::read(file) {
        Ok(bytes) => serde_json::from_slice::<Kept>(&bytes).map_err(|e| unread(&e)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Kept::default()),
        Err(e) => Err(unread(&e)),
    }
}

/// What the model API holds of its file: the switch and the ids, and,
/// while the file cannot be read, why, so nothing overwrites it.
struct KeptFile {
    kept: Kept,
    unread: Option<String>,
}

/// The token as the keychain gave it: none before the first turn-on, the
/// token, or why the keychain did not give it, which never makes a new one.
enum Token {
    Absent,
    Held(String),
    Unread(String),
}

impl Token {
    fn read(secrets: &KeychainStore) -> Token {
        match secrets.get(TOKEN_ACCOUNT) {
            Ok(Some(token)) => Token::Held(token),
            Ok(None) => Token::Absent,
            Err(e) => Token::Unread(format!(
                "The keychain did not give the model API's token: {e}."
            )),
        }
    }

    fn held(&self) -> Option<&str> {
        match self {
            Token::Held(token) => Some(token),
            Token::Absent | Token::Unread(_) => None,
        }
    }

    fn unread(&self) -> Option<&str> {
        match self {
            Token::Unread(words) => Some(words),
            Token::Absent | Token::Held(_) => None,
        }
    }
}

/// The port's listener, which ends `closed` once the server lets it go.
struct Watched {
    listener: TcpListener,
    _closed: oneshot::Sender<()>,
}

impl axum::serve::Listener for Watched {
    type Io = TcpStream;
    type Addr = SocketAddr;

    async fn accept(&mut self) -> (TcpStream, SocketAddr) {
        axum::serve::Listener::accept(&mut self.listener).await
    }

    fn local_addr(&self) -> std::io::Result<SocketAddr> {
        self.listener.local_addr()
    }
}

/// The port while it listens: dropping it stops taking connections, lets
/// each request under way end, and gives the port back to the fence.
struct Listening {
    closing: CancellationToken,
    closed: oneshot::Receiver<()>,
    _served: Served,
}

impl Listening {
    /// Stops taking connections and waits until the port is free again.
    async fn close(mut self) {
        self.closing.cancel();
        let _ = (&mut self.closed).await;
    }
}

impl Drop for Listening {
    fn drop(&mut self) {
        self.closing.cancel();
    }
}

/// The port that listens while the switch is on.
struct Control {
    listening: Option<Listening>,
    /// Why the port does not listen as the switch says.
    problem: Option<String>,
}

pub(crate) struct ModelApi {
    registry: Arc<Registry>,
    secrets: Arc<KeychainStore>,
    file: PathBuf,
    log: Arc<dyn Log>,
    emit: Emit,
    control: tokio::sync::Mutex<Control>,
    kept: Mutex<KeptFile>,
    /// The token a request must carry.
    token: Mutex<Token>,
    /// Held while the token is read from the keychain or a new one is
    /// minted, so the keychain and the token held always agree.
    minting: Mutex<()>,
}

type Shared = Arc<ModelApi>;

impl ModelApi {
    /// Reads the file and the token, and opens the port when the switch
    /// is on. A file that cannot be read keeps the model API off until it
    /// is read again, a token the keychain did not give keeps the port
    /// closed, and a port that does not open keeps the switch on; the
    /// state says why each time.
    pub async fn start(
        registry: Arc<Registry>,
        secrets: Arc<KeychainStore>,
        data_root: &Path,
        log: Arc<dyn Log>,
        emit: Emit,
    ) -> Arc<ModelApi> {
        let file = data_root.join(KEPT_FILE);
        let kept = match read_kept(&file) {
            Ok(kept) => KeptFile { kept, unread: None },
            Err(words) => {
                log.write("model-api", LogLevel::Error, &words);
                KeptFile {
                    kept: Kept::default(),
                    unread: Some(words),
                }
            }
        };
        let token = Token::read(&secrets);
        if let Some(words) = token.unread() {
            log.write("model-api", LogLevel::Error, words);
        }
        let on = kept.kept.on;
        let api = Arc::new(ModelApi {
            registry,
            secrets,
            file,
            log,
            emit,
            control: tokio::sync::Mutex::new(Control {
                listening: None,
                problem: None,
            }),
            kept: Mutex::new(kept),
            token: Mutex::new(token),
            minting: Mutex::new(()),
        });
        if on {
            let mut control = api.control.lock().await;
            api.listen(&mut control).await;
        }
        api
    }

    /// Opens the port, minting the token first where the keychain holds
    /// none; what stops it is the control's problem.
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

    /// The token, read again where the keychain did not give it before,
    /// and minted where the keychain answers that it holds none.
    fn token_or_mint(&self) -> Result<(), String> {
        let _minting = locked(&self.minting);
        if locked(&self.token).unread().is_some() {
            let read = Token::read(&self.secrets);
            *locked(&self.token) = read;
        }
        let absent = match &*locked(&self.token) {
            Token::Held(_) => false,
            Token::Absent => true,
            Token::Unread(words) => return Err(words.clone()),
        };
        if absent { self.mint_held() } else { Ok(()) }
    }

    /// A new token in the keychain, in place of the one before.
    fn mint(&self) -> Result<(), String> {
        let _minting = locked(&self.minting);
        self.mint_held()
    }

    /// A new token, while the minting lock is held: the keychain first,
    /// then the token every request is checked against.
    fn mint_held(&self) -> Result<(), String> {
        let token = random_hex(32);
        self.secrets
            .set(TOKEN_ACCOUNT, &token)
            .map_err(|e| format!("The keychain did not keep the model API's new token: {e}."))?;
        *locked(&self.token) = Token::Held(token);
        Ok(())
    }

    /// Reads the file again where it could not be read before: the file
    /// read gives the switch and the ids, and a switch that is on opens the
    /// port. Answers the file's words while it still cannot be read.
    async fn reread(self: &Arc<Self>, control: &mut Control) -> Result<(), String> {
        let on = {
            let mut file = locked(&self.kept);
            if file.unread.is_none() {
                return Ok(());
            }
            match read_kept(&self.file) {
                Ok(read) => {
                    file.kept = read;
                    file.unread = None;
                    file.kept.on
                }
                Err(words) => {
                    file.unread = Some(words.clone());
                    return Err(words);
                }
            }
        };
        if on {
            self.listen(control).await;
        }
        (self.emit)(ModelEvent::ApiChanged);
        Ok(())
    }

    /// Writes the file; a write that fails is logged and answered in words.
    fn save(&self, file: &KeptFile) -> Result<(), String> {
        let text = serde_json::to_string_pretty(&file.kept).map_err(|e| e.to_string())?;
        atomic_write(&self.file, format!("{text}\n").as_bytes()).map_err(|e| {
            let words = format!("The file {} was not written: {e}.", self.file.display());
            self.log.write("model-api", LogLevel::Error, &words);
            words
        })
    }

    /// Binds the port and serves it until the listening ends.
    async fn open(self: &Arc<Self>) -> Result<Listening, String> {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, MODEL_API_PORT))
            .await
            .map_err(|e| match e.kind() {
                std::io::ErrorKind::AddrInUse => {
                    format!("Another program uses port {MODEL_API_PORT}.")
                }
                _ => format!("Port {MODEL_API_PORT} cannot be opened: {e}."),
            })?;
        let served = Served::hold(MODEL_API_PORT);
        let (closed_tx, closed) = oneshot::channel();
        let watched = Watched {
            listener,
            _closed: closed_tx,
        };
        let closing = CancellationToken::new();
        let until = closing.clone();
        let router = routes(self.clone());
        tokio::spawn(async move {
            let _ = axum::serve(watched, router)
                .with_graceful_shutdown(async move { until.cancelled().await })
                .await;
        });
        Ok(Listening {
            closing,
            closed,
            _served: served,
        })
    }

    /// Every model the model API names, in catalogue order, with its id:
    /// the one it was given before, or a new one, given in the order of the
    /// cards' ids and kept from then on. While the file cannot be read, a
    /// model gets no id and is not named.
    fn named(&self) -> Vec<(String, ApiModel)> {
        let models = self.registry.api_models();
        let mut file = locked(&self.kept);
        let mut given: HashMap<String, String> = file
            .kept
            .ids
            .iter()
            .map(|(id, card)| (card.clone(), id.clone()))
            .collect();
        if file.unread.is_none() {
            let mut fresh: Vec<&ApiModel> = models
                .iter()
                .filter(|model| !given.contains_key(&model.card))
                .collect();
            fresh.sort_by(|a, b| a.card.cmp(&b.card));
            for model in &fresh {
                let id = new_id(model, &file.kept.ids);
                file.kept.ids.insert(id.clone(), model.card.clone());
                given.insert(model.card.clone(), id);
            }
            if !fresh.is_empty() {
                let _ = self.save(&file);
            }
        }
        drop(file);
        models
            .into_iter()
            .filter_map(|model| Some((given.get(&model.card)?.clone(), model)))
            .collect()
    }

    /// Where a request for a model by its id goes, or why it goes nowhere.
    fn resolve(&self, id: &str, purpose: Purpose) -> Result<Serving, Unserved> {
        let card_of = |api: &ModelApi| locked(&api.kept).kept.ids.get(id).cloned();
        let card = match card_of(self) {
            Some(card) => card,
            None => {
                self.named();
                card_of(self).ok_or_else(|| no_model(id))?
            }
        };
        self.registry.serving(&card, id, purpose)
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

    /// The state, after the file is read again where it could not be
    /// read before.
    pub async fn state(self: &Arc<Self>) -> ModelApiState {
        let port = {
            let mut control = self.control.lock().await;
            let _ = self.reread(&mut control).await;
            control.problem.clone()
        };
        let models = self.served();
        let file = locked(&self.kept).unread.clone();
        let token = locked(&self.token).unread().map(str::to_string);
        ModelApiState {
            on: locked(&self.kept).kept.on,
            address: format!("http://127.0.0.1:{MODEL_API_PORT}"),
            problem: port.or(file).or(token),
            token: locked(&self.token).held().map(str::to_string),
            models,
            tools: CODING_TOOLS
                .iter()
                .map(|tool| ModelApiTool {
                    tool: tool.word.to_string(),
                    name: tool.name.to_string(),
                })
                .collect(),
        }
    }

    /// Turns the model API on or off and keeps the switch, all under the
    /// control lock so the switch saved is the port's: on opens the port,
    /// or tries again where it did not open; off closes it and waits until
    /// the port is free. A file that cannot be read changes nothing, and a
    /// switch the file did not keep is answered in words after.
    pub async fn set_on(self: &Arc<Self>, on: bool) -> Result<(), String> {
        let mut control = self.control.lock().await;
        self.reread(&mut control).await?;
        if on && control.listening.is_none() {
            self.listen(&mut control).await;
        }
        if !on {
            if let Some(listening) = control.listening.take() {
                listening.close().await;
            }
            control.problem = None;
        }
        let saved = {
            let mut file = locked(&self.kept);
            file.kept.on = on;
            self.save(&file)
        };
        drop(control);
        (self.emit)(ModelEvent::ApiChanged);
        saved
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
        match (carried, held.held()) {
            (Some(carried), Some(held)) => {
                Sha256::digest(carried.as_bytes()) == Sha256::digest(held.as_bytes())
            }
            _ => false,
        }
    }

    pub async fn close(&self) {
        if let Some(listening) = self.control.lock().await.listening.take() {
            listening.close().await;
        }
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
    Size,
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
            Refusal::Size => StatusCode::PAYLOAD_TOO_LARGE,
            Refusal::Away => StatusCode::SERVICE_UNAVAILABLE,
        }
    }

    fn openai(self) -> (&'static str, Option<&'static str>) {
        match self {
            Refusal::Token => ("invalid_request_error", Some("invalid_api_key")),
            Refusal::Model => ("invalid_request_error", Some("model_not_found")),
            Refusal::Away => ("server_error", None),
            Refusal::Host | Refusal::Route | Refusal::Body | Refusal::Size => {
                ("invalid_request_error", None)
            }
        }
    }

    fn anthropic(self) -> &'static str {
        match self {
            Refusal::Host => "permission_error",
            Refusal::Token => "authentication_error",
            Refusal::Route | Refusal::Model => "not_found_error",
            Refusal::Body => "invalid_request_error",
            Refusal::Size => "request_too_large",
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
/// token first.
fn routes(api: Shared) -> Router {
    let mut router = Router::new().route("/v1/models", get(models));
    for path in FORWARDED {
        router = router.route(path, post(forward));
    }
    router
        .fallback(unknown)
        .method_not_allowed_fallback(unknown)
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
/// its answer streamed back as the Server sends it. A body larger than a
/// Server reads is refused before any of it goes on.
async fn forward(State(api): State<Shared>, uri: Uri, body: Body) -> Response {
    let path = uri.path();
    let shape = Shape::of(path);
    let body = match Limited::new(body, MAX_BODY).collect().await {
        Ok(collected) => collected.to_bytes(),
        Err(e) if e.downcast_ref::<LengthLimitError>().is_some() => {
            let words = format!(
                "The request is larger than a Server reads: its body holds at most {} MiB.",
                MAX_BODY / (1024 * 1024)
            );
            return rejected(shape, Refusal::Size, &words);
        }
        Err(_) => return rejected(shape, Refusal::Body, "The body did not arrive whole."),
    };
    let Ok(mut fields) = serde_json::from_slice::<IndexMap<String, Box<RawValue>>>(&body) else {
        return rejected(shape, Refusal::Body, "The body is not a JSON object.");
    };
    let named = fields
        .get("model")
        .and_then(|raw| serde_json::from_str::<String>(raw.get()).ok());
    let Some(named) = named else {
        return rejected(shape, Refusal::Body, "The request names no model.");
    };
    let serving = match api.resolve(&named, Purpose::Request) {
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
        Err(e) => {
            let words = api
                .registry
                .away_from(&e.provider)
                .filter(|_| e.cause.is_some())
                .unwrap_or(e.message);
            rejected(shape, Refusal::Away, &words)
        }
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
    let Some(tool) = coding_tool(tool) else {
        return refused(ErrorCode::Invalid, format!("no coding tool \"{tool}\""));
    };
    match api.resolve(model, Purpose::Launch) {
        Ok(_) => {}
        Err(Unserved::Unknown(words)) => return refused(ErrorCode::NotFound, words),
        Err(Unserved::Away(words)) => return refused(ErrorCode::Unavailable, words),
    }
    let program = match std::env::current_exe() {
        Ok(program) => program.display().to_string(),
        Err(e) => return fault(format!("this program's path is not known: {e}")),
    };
    axum::Json(ModelApiLaunch {
        program,
        args: vec![
            "launch".into(),
            tool.word.into(),
            "--model".into(),
            model.clone(),
        ],
    })
    .into_response()
}
