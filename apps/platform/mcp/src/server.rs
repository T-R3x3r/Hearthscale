//! One MCP server the platform holds a connection to: a connector, or a
//! server an app's manifest names in `mcp`. The connection keeps its state,
//! starts again with a backoff when it is lost, lists the server's tools
//! with what their annotations and `_meta.ui` say, calls them, reads the
//! server's resources and its `ui://` views, and passes the forms the
//! server asks the person to fill to the call that asked for them.
//!
//! The client declares form elicitation twice: the standard
//! `elicitation.form` and OpenAI's `extensions["openai/elicitation"].form`,
//! whose requests arrive as `openai/elicitation/create`. Both become one
//! `elicitation` card.

use std::collections::{BTreeMap, HashMap};
use std::future::Future;
use std::pin::Pin;
use std::sync::{Arc, Mutex, Weak};
use std::time::Duration;

use contract::app::{ToolVisibility, ViewSize};
use contract::connectors::ConnectorState;
use contract::session::Content;
use indexmap::IndexMap;
use ports::tools::{ElicitAnswer, ElicitForm, RemoteRun};
use ports::{Log, LogLevel};
use rmcp::model::{
    CallToolRequest, CallToolRequestParams, CancelledNotification, CancelledNotificationParam,
    ClientCapabilities, ClientConfig, ClientNotification, ClientRequest, CustomRequest,
    CustomResult, ElicitRequestParams, ElicitResult, ElicitationAction, ElicitationCapability,
    ErrorCode, ErrorData, FormElicitationCapability, Implementation, MetaObject,
    ProgressNotificationParam, ProgressToken, ProtocolVersion, ReadResourceRequest,
    ReadResourceRequestParams, RequestId, RequestMetaObject, ServerResult,
};
use rmcp::service::{
    InboundStreamOrigin, NotificationContext, PeerRequestOptions, RequestContext, RunningService,
};
use rmcp::{ClientHandler, RoleClient, ServiceExt};
use serde_json::{Map, Value, json};
use tokio::sync::{mpsc, oneshot};
use tokio::task::JoinHandle;
use tokio_util::sync::CancellationToken;
use toolkit::js;
use toolkit::locked;
use toolkit::schemas::schema_error;

use crate::transport::Opened;

const BACKOFF_MIN_MS: u64 = 1_000;
const BACKOFF_MAX_MS: u64 = 60_000;
const BACKOFF_TRIES: u32 = 10;
/// A server that has never connected fails in seconds, not minutes, after
/// this many starts: a bad entry or address does not fix itself.
const FIRST_CONNECT_TRIES: u32 = 3;
const FIRST_CONNECT_DELAY_MS: u64 = 2_000;
pub const CONNECT_TIMEOUT: Duration = Duration::from_secs(30);
const CALL_TIMEOUT: Duration = Duration::from_secs(120);
/// The most of one result the model reads; the rest is kept as an asset.
const RESULT_CHARS: usize = 50_000;
/// Descriptions are clipped before they enter any index or prompt.
const DESCRIPTION_CHARS: usize = 400;

/// OpenAI's form elicitation: its capability key and its request.
const OPENAI_ELICITATION: &str = "openai/elicitation";
const OPENAI_ELICITATION_CREATE: &str = "openai/elicitation/create";

/// The MIME type of an MCP Apps view document.
const VIEW_MIME: &str = "text/html;profile=mcp-app";

/// The display modes a view may take, as MCP Apps names them.
const VIEW_MODES: [(&str, ViewSize); 2] = [
    ("inline", ViewSize::Inline),
    ("fullscreen", ViewSize::Fullscreen),
];

/// One tool as the server lists it.
#[derive(Debug, Clone, PartialEq)]
pub struct LiveTool {
    pub name: String,
    /// The words a person reads for it: its title, else its name.
    pub title: String,
    pub description: String,
    pub input_schema: Map<String, Value>,
    pub output_schema: Option<Map<String, Value>>,
    /// The server's `readOnlyHint`.
    pub read_only: bool,
    /// The server's `openWorldHint`, which MCP takes as true when absent.
    pub open_world: bool,
    /// Who may call it, as `_meta.ui.visibility` names them: `model`, an
    /// agent; `app`, the server's own views. Both when absent.
    pub visibility: Vec<ToolVisibility>,
    /// The `ui://` view that renders its results, from
    /// `_meta.ui.resourceUri`.
    pub view: Option<String>,
    /// Why the tool cannot be called: a schema that does not compile, or an
    /// output schema that is not an object schema.
    pub problem: Option<String>,
}

/// The origins a view's `_meta.ui.csp` asks the host for.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct ViewCsp {
    pub connect_domains: Vec<String>,
    pub resource_domains: Vec<String>,
    pub frame_domains: Vec<String>,
}

/// A `ui://` view as its server serves it: the whole document and what its
/// `_meta.ui` asks of the host.
#[derive(Debug, Clone, PartialEq)]
pub struct McpView {
    pub html: String,
    pub csp: ViewCsp,
    pub prefers_border: Option<bool>,
    /// The modes the host offers, narrowed to the ones the resource's
    /// `_meta["openai/ui"].availableDisplayModes` names.
    pub modes: Vec<ViewSize>,
}

/// What a call answers: the content and the structured object, the values
/// for the view that never reach a model, whether it failed, and the
/// `ui://` view the tool names for its results.
#[derive(Debug, Clone, PartialEq)]
pub struct McpCallResult {
    pub content: Vec<Content>,
    pub structured: Option<Map<String, Value>>,
    pub meta: Option<Map<String, Value>>,
    pub is_error: bool,
    pub view: Option<String>,
}

pub type BoxFuture<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;

/// A form a running call relays to its card, with where its answer goes.
type FormAsk = (ElicitForm, oneshot::Sender<ElicitAnswer>);

/// One call running on the server: its number, the id of its request once
/// it is sent, and where the forms it asks for go.
struct Running {
    call: u64,
    request: Option<RequestId>,
    forms: mpsc::UnboundedSender<FormAsk>,
}

/// Runs its step when it is dropped: a call's entries leave the server's
/// lists when the call ends, also when its future is dropped.
struct OnDrop<F: FnMut()>(F);

impl<F: FnMut()> Drop for OnDrop<F> {
    fn drop(&mut self) {
        (self.0)();
    }
}

pub type Open = Box<dyn Fn() -> BoxFuture<'static, Result<Opened, String>> + Send + Sync>;

pub struct McpServerOptions {
    /// The log line prefix.
    pub label: String,
    pub log: Arc<dyn Log>,
    /// Opens the transport to the server. An error whose words start with
    /// `unavailable:` names why the server cannot run on this machine.
    pub open: Open,
    /// The state or the tool list changed.
    pub changed: Option<Box<dyn Fn() + Send + Sync>>,
    /// The tool list arrived, on a connect or a change notice.
    pub listed: Option<Box<dyn Fn() -> BoxFuture<'static, ()> + Send + Sync>>,
}

type Client = RunningService<RoleClient, Handler>;

struct Inner {
    state: ConnectorState,
    error: Option<String>,
    tools: IndexMap<String, LiveTool>,
    /// Whether `tools` holds a listing of the connection.
    listed: bool,
    client: Option<Arc<Client>>,
    retries: u32,
    retry: Option<JoinHandle<()>>,
    /// Increases on every (re)connect so a stale attempt cannot write.
    epoch: u64,
    ever_connected: bool,
    /// The `_meta` of each resource as the server lists it, read once per
    /// connection and again after a change notice.
    listed_meta: Option<HashMap<String, Map<String, Value>>>,
    /// Set by the transport when the server refused a request for want of
    /// a sign-in.
    unauthorized: bool,
}

pub struct McpServer {
    options: McpServerOptions,
    inner: Mutex<Inner>,
    /// The calls running now.
    running: Mutex<Vec<Running>>,
    /// The progress of the calls running now goes here, by their token.
    progress: Mutex<HashMap<ProgressToken, mpsc::UnboundedSender<String>>>,
    next_call: Mutex<u64>,
    me: Weak<McpServer>,
}

/// The client half the server reaches back through: forms, change notices
/// and progress.
#[derive(Clone)]
pub struct Handler {
    server: Weak<McpServer>,
}

impl ClientHandler for Handler {
    fn get_info(&self) -> ClientConfig {
        let mut elicitation = ElicitationCapability::default();
        elicitation.form = Some(FormElicitationCapability::default());
        let mut capabilities = ClientCapabilities::default();
        capabilities.elicitation = Some(elicitation);
        capabilities.extensions = Some(BTreeMap::from([(
            OPENAI_ELICITATION.to_string(),
            Map::from_iter([("form".to_string(), json!({}))]),
        )]));
        // The handshake names the newest version that still has one, as the
        // TypeScript SDK's client does.
        ClientConfig::new(capabilities, Implementation::new("hearthscale", "2"))
            .with_protocol_version(ProtocolVersion::LATEST_WITH_INITIALIZE)
    }

    async fn create_elicitation(
        &self,
        request: ElicitRequestParams,
        context: RequestContext<RoleClient>,
    ) -> Result<ElicitResult, ErrorData> {
        let params = serde_json::to_value(&request).unwrap_or(Value::Null);
        let answer = self.elicit(&params, &context).await?;
        Ok(elicit_result(answer))
    }

    async fn on_custom_request(
        &self,
        request: CustomRequest,
        context: RequestContext<RoleClient>,
    ) -> Result<CustomResult, ErrorData> {
        if request.method != OPENAI_ELICITATION_CREATE {
            return Err(ErrorData::new(
                ErrorCode::METHOD_NOT_FOUND,
                format!("Method not found: {}", request.method),
                None,
            ));
        }
        let params = request.params.unwrap_or_else(|| json!({}));
        let answer = self.elicit(&params, &context).await?;
        Ok(CustomResult(
            serde_json::to_value(elicit_result(answer)).unwrap_or(Value::Null),
        ))
    }

    async fn on_tool_list_changed(&self, _context: NotificationContext<RoleClient>) {
        if let Some(server) = self.server.upgrade() {
            tokio::spawn(async move {
                if let Err(e) = server.refresh_tools().await {
                    server.options.log.write(
                        &server.options.label,
                        LogLevel::Error,
                        &format!("the changed tool list could not be read: {e}"),
                    );
                }
            });
        }
    }

    async fn on_resource_list_changed(&self, _context: NotificationContext<RoleClient>) {
        if let Some(server) = self.server.upgrade() {
            locked(&server.inner).listed_meta = None;
        }
    }

    async fn on_progress(
        &self,
        params: ProgressNotificationParam,
        _context: NotificationContext<RoleClient>,
    ) {
        let Some(server) = self.server.upgrade() else {
            return;
        };
        let listener = locked(&server.progress)
            .get(&params.progress_token)
            .cloned();
        if let Some(listener) = listener {
            let _ = listener.send(
                params
                    .message
                    .unwrap_or_else(|| format!("progress {}", js_number(params.progress))),
            );
        }
    }
}

fn js_number(n: f64) -> String {
    toolkit::js::stringify(&json!(n))
}

fn elicit_result(answer: ElicitAnswer) -> ElicitResult {
    match answer {
        ElicitAnswer::Accept(content) => {
            let mut result = ElicitResult::new(ElicitationAction::Accept);
            result.content = Some(Value::Object(content));
            result
        }
        ElicitAnswer::Decline => ElicitResult::new(ElicitationAction::Decline),
        ElicitAnswer::Cancel => ElicitResult::new(ElicitationAction::Cancel),
    }
}

impl Handler {
    /// Answers a form request through the call that asked for it: the call
    /// whose response stream carried it, or, where the transport tells no
    /// stream, the one call running. A form whose call ended, or that came
    /// while no call runs, belongs to no conversation and no view, and is
    /// cancelled; one the transport does not tie to a call while several
    /// run is declined.
    async fn elicit(
        &self,
        params: &Value,
        context: &RequestContext<RoleClient>,
    ) -> Result<ElicitAnswer, ErrorData> {
        let Some(schema) = params.get("requestedSchema").and_then(Value::as_object) else {
            return Err(ErrorData::invalid_params(
                "a form request carries its requestedSchema",
                None,
            ));
        };
        let Some(server) = self.server.upgrade() else {
            return Ok(ElicitAnswer::Cancel);
        };
        let handler = {
            let running = locked(&server.running);
            match context.extensions.get::<InboundStreamOrigin>() {
                Some(InboundStreamOrigin::OutboundRequest(id)) => running
                    .iter()
                    .find(|r| r.request.as_ref() == Some(id))
                    .map(|r| r.forms.clone()),
                _ if running.len() > 1 => return Ok(ElicitAnswer::Decline),
                _ => running.first().map(|r| r.forms.clone()),
            }
        };
        let Some(handler) = handler else {
            return Ok(ElicitAnswer::Cancel);
        };
        let (answer, answered) = oneshot::channel();
        let form = ElicitForm {
            message: params
                .get("message")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_string(),
            schema: schema.clone(),
        };
        if handler.send((form, answer)).is_err() {
            return Ok(ElicitAnswer::Cancel);
        }
        Ok(answered.await.unwrap_or(ElicitAnswer::Cancel))
    }
}

/// The modes a view's resource `_meta` allows.
fn view_modes(meta: &Map<String, Value>) -> Vec<ViewSize> {
    let named = meta
        .get("openai/ui")
        .and_then(|ui| ui.get("availableDisplayModes"))
        .and_then(Value::as_array);
    VIEW_MODES
        .iter()
        .filter(|(mode, _)| named.is_none_or(|named| named.iter().any(|n| n == mode)))
        .map(|(_, size)| *size)
        .collect()
}

/// A list of origins out of a CSP field of `_meta.ui`.
fn origins(value: Option<&Value>) -> Vec<String> {
    value
        .and_then(Value::as_array)
        .map(|values| {
            values
                .iter()
                .filter_map(Value::as_str)
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default()
}

/// One tool of a listing as the platform holds it.
fn live_tool(tool: &Value) -> Option<LiveTool> {
    let name = tool.get("name")?.as_str()?.to_string();
    let input_schema = tool
        .get("inputSchema")
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default();
    let output_schema = tool.get("outputSchema").and_then(Value::as_object).cloned();
    let input = schema_error(&input_schema);
    let output = output_schema.as_ref().and_then(schema_error);
    let problem = if let Some(input) = input {
        Some(format!("its input schema does not compile: {input}"))
    } else if output_schema
        .as_ref()
        .is_some_and(|o| o.get("type").and_then(Value::as_str) != Some("object"))
    {
        Some("its output schema is not an object schema".to_string())
    } else {
        output.map(|output| format!("its output schema does not compile: {output}"))
    };
    let annotations = tool.get("annotations");
    let hint = |key: &str| {
        annotations
            .and_then(|a| a.get(key))
            .and_then(Value::as_bool)
    };
    let ui = tool.get("_meta").and_then(|m| m.get("ui"));
    let visibility = match ui
        .and_then(|ui| ui.get("visibility"))
        .and_then(Value::as_array)
    {
        Some(named) => named
            .iter()
            .filter_map(|v| match v.as_str() {
                Some("model") => Some(ToolVisibility::Model),
                Some("app") => Some(ToolVisibility::App),
                _ => None,
            })
            .collect(),
        None => vec![ToolVisibility::Model, ToolVisibility::App],
    };
    let title = tool
        .get("title")
        .and_then(Value::as_str)
        .or_else(|| {
            annotations
                .and_then(|a| a.get("title"))
                .and_then(Value::as_str)
        })
        .unwrap_or(&name)
        .to_string();
    let description = tool
        .get("description")
        .and_then(Value::as_str)
        .unwrap_or(&name);
    Some(LiveTool {
        title,
        description: js::slice(description, 0, DESCRIPTION_CHARS),
        input_schema,
        output_schema,
        read_only: hint("readOnlyHint") == Some(true),
        open_world: hint("openWorldHint") != Some(false),
        visibility,
        view: ui
            .and_then(|ui| ui.get("resourceUri"))
            .and_then(Value::as_str)
            .filter(|uri| uri.starts_with("ui://"))
            .map(str::to_string),
        problem,
        name,
    })
}

/// The words of a failed request.
pub(crate) fn request_words(e: &rmcp::ServiceError) -> String {
    match e {
        rmcp::ServiceError::McpError(error) => {
            format!("the server answered with an error: {}", error.message)
        }
        rmcp::ServiceError::Timeout { timeout } => no_answer_words(*timeout),
        rmcp::ServiceError::TransportClosed => "the connection to the server closed".into(),
        other => other.to_string(),
    }
}

/// The words of a server that did not answer in time.
pub(crate) fn no_answer_words(timeout: Duration) -> String {
    format!(
        "the server did not answer within {} seconds",
        timeout.as_secs()
    )
}

impl McpServer {
    pub fn new(options: McpServerOptions, state: ConnectorState) -> Arc<McpServer> {
        Arc::new_cyclic(|me| McpServer {
            options,
            inner: Mutex::new(Inner {
                state,
                error: None,
                tools: IndexMap::new(),
                listed: false,
                client: None,
                retries: 0,
                retry: None,
                epoch: 0,
                ever_connected: false,
                listed_meta: None,
                unauthorized: false,
            }),
            running: Mutex::new(Vec::new()),
            progress: Mutex::new(HashMap::new()),
            next_call: Mutex::new(0),
            me: me.clone(),
        })
    }

    pub fn state(&self) -> ConnectorState {
        locked(&self.inner).state
    }

    pub fn error(&self) -> Option<String> {
        locked(&self.inner).error.clone()
    }

    pub fn tools(&self) -> IndexMap<String, LiveTool> {
        locked(&self.inner).tools.clone()
    }

    pub fn tool(&self, name: &str) -> Option<LiveTool> {
        locked(&self.inner).tools.get(name).cloned()
    }

    /// Whether the connection listed the server's tools.
    pub fn listed(&self) -> bool {
        locked(&self.inner).listed
    }

    pub fn set_state(&self, state: ConnectorState, error: Option<String>) {
        {
            let mut inner = locked(&self.inner);
            inner.state = state;
            inner.error = error;
        }
        if let Some(changed) = &self.options.changed {
            changed();
        }
    }

    /// The transport saw the server refuse a request for want of a sign-in.
    pub fn mark_unauthorized(&self) {
        locked(&self.inner).unauthorized = true;
    }

    /// Connects with a fresh try budget.
    pub async fn restart(self: &Arc<Self>) {
        locked(&self.inner).retries = 0;
        self.connect().await;
    }

    pub async fn connect(self: &Arc<Self>) {
        let epoch = {
            let mut inner = locked(&self.inner);
            inner.epoch += 1;
            if let Some(retry) = inner.retry.take() {
                retry.abort();
            }
            inner.unauthorized = false;
            inner.epoch
        };
        self.teardown().await;
        self.set_state(ConnectorState::Connecting, None);
        let stale = || locked(&self.inner).epoch != epoch;
        let connected = async {
            let opened = (self.options.open)().await?;
            if stale() {
                opened.close();
                return Ok(None);
            }
            let ended = opened.ended();
            let handler = Handler {
                server: self.me.clone(),
            };
            let client = tokio::time::timeout(CONNECT_TIMEOUT, async {
                match opened {
                    Opened::Isolate(transport) => handler.serve(transport).await,
                    Opened::Http(transport) => handler.serve(*transport).await,
                }
            })
            .await
            .map_err(|_| no_answer_words(CONNECT_TIMEOUT))?
            .map_err(|e| e.to_string())?;
            Ok::<_, String>(Some((Arc::new(client), ended)))
        }
        .await;
        match connected {
            Ok(Some((client, ended))) => {
                if stale() {
                    close_client(client);
                    return;
                }
                {
                    let mut inner = locked(&self.inner);
                    inner.client = Some(client);
                    inner.retries = 0;
                    inner.ever_connected = true;
                }
                if let Some(ended) = ended {
                    self.watch_end(ended, epoch);
                }
                match self.refresh_tools().await {
                    Ok(()) if !stale() => self.set_state(ConnectorState::Connected, None),
                    Ok(()) => {}
                    Err(reason) => self.failed(epoch, reason).await,
                }
            }
            Ok(None) => {}
            Err(reason) => self.failed(epoch, reason).await,
        }
    }

    async fn failed(self: &Arc<Self>, epoch: u64, reason: String) {
        if locked(&self.inner).epoch != epoch {
            return;
        }
        self.teardown().await;
        let (unauthorized, parked) = {
            let inner = locked(&self.inner);
            (inner.unauthorized, inner.state == ConnectorState::NeedsAuth)
        };
        if unauthorized {
            self.set_state(ConnectorState::NeedsAuth, None);
            return;
        }
        // A refusal for a missing scope already parked the server for a
        // sign-in, with the scope's words.
        if parked {
            return;
        }
        if let Some(why) = reason.strip_prefix("unavailable:") {
            self.set_state(ConnectorState::Unavailable, Some(js::trim(why).to_string()));
            return;
        }
        self.options
            .log
            .write(&self.options.label, LogLevel::Error, &reason);
        self.schedule_reconnect(Some(reason));
    }

    /// A server that ends while connected starts again.
    fn watch_end(self: &Arc<Self>, ended: BoxFuture<'static, String>, epoch: u64) {
        let me = self.me.clone();
        tokio::spawn(async move {
            ended.await;
            let Some(server) = me.upgrade() else {
                return;
            };
            let current = {
                let inner = locked(&server.inner);
                inner.epoch == epoch && inner.state == ConnectorState::Connected
            };
            if current {
                server.teardown().await;
                server.schedule_reconnect(None);
            }
        });
    }

    /// Ends the connection and stays in `state` until the next connect.
    pub async fn stop(&self, state: ConnectorState) {
        self.halt();
        self.teardown().await;
        self.set_state(state, None);
    }

    /// Ends the connection for good, as the daemon closes.
    pub async fn close(&self) {
        self.halt();
        self.teardown().await;
    }

    fn halt(&self) {
        let mut inner = locked(&self.inner);
        inner.epoch += 1;
        if let Some(retry) = inner.retry.take() {
            retry.abort();
        }
    }

    fn schedule_reconnect(self: &Arc<Self>, error: Option<String>) {
        let (first, retries) = {
            let inner = locked(&self.inner);
            (!inner.ever_connected, inner.retries)
        };
        // The first connect's budget counts its first start; a lost
        // connection's counts the reconnects after it.
        let budget = if first {
            FIRST_CONNECT_TRIES - 1
        } else {
            BACKOFF_TRIES
        };
        if retries >= budget {
            self.set_state(
                ConnectorState::Failed,
                Some(
                    error.unwrap_or_else(|| {
                        "the connection was lost and ten reconnects failed".into()
                    }),
                ),
            );
            return;
        }
        let delay = if first {
            FIRST_CONNECT_DELAY_MS
        } else {
            BACKOFF_MAX_MS.min(BACKOFF_MIN_MS * 2u64.pow(retries))
        };
        locked(&self.inner).retries += 1;
        self.set_state(ConnectorState::Connecting, error);
        let me = self.me.clone();
        let retry = tokio::spawn(async move {
            tokio::time::sleep(Duration::from_millis(delay)).await;
            if let Some(server) = me.upgrade() {
                // The retry that fired lets go of its own handle, so the
                // connect does not end the task it runs in.
                locked(&server.inner).retry.take();
                server.connect().await;
            }
        });
        locked(&self.inner).retry = Some(retry);
    }

    async fn teardown(&self) {
        let client = {
            let mut inner = locked(&self.inner);
            inner.listed_meta = None;
            inner.tools.clear();
            inner.listed = false;
            inner.client.take()
        };
        if let Some(client) = client {
            close_client(client);
        }
    }

    fn client(&self) -> Option<Arc<Client>> {
        locked(&self.inner).client.clone()
    }

    async fn refresh_tools(&self) -> Result<(), String> {
        let Some(client) = self.client() else {
            return Ok(());
        };
        let listed = client
            .list_all_tools()
            .await
            .map_err(|e| request_words(&e))?;
        {
            let mut inner = locked(&self.inner);
            inner.tools = listed
                .iter()
                .filter_map(|tool| live_tool(&serde_json::to_value(tool).ok()?))
                .map(|t| (t.name.clone(), t))
                .collect();
            inner.listed = true;
        }
        if let Some(listed) = &self.options.listed {
            listed().await;
        }
        if let Some(changed) = &self.options.changed {
            changed();
        }
        Ok(())
    }

    /// The client of a connected server, or the reason there is none.
    fn connected(&self) -> Result<Arc<Client>, String> {
        let inner = locked(&self.inner);
        match (&inner.client, inner.state) {
            (Some(client), ConnectorState::Connected) => Ok(client.clone()),
            (_, state) => Err(format!("the server {}", state_words(state))),
        }
    }

    /// One `resources/read` on the server, as it answers it.
    pub async fn read(&self, uri: &str, meta: Option<Map<String, Value>>) -> Result<Value, String> {
        let client = self.connected()?;
        let mut params = ReadResourceRequestParams::new(uri);
        params.meta = meta.map(|m| RequestMetaObject(MetaObject(m)));
        let answer = client
            .send_request(ClientRequest::ReadResourceRequest(
                ReadResourceRequest::new(params),
            ))
            .await
            .map_err(|e| request_words(&e))?;
        match answer {
            ServerResult::ReadResourceResult(result) => {
                Ok(serde_json::to_value(&result).unwrap_or(Value::Null))
            }
            _ => Err("the server answered resources/read with something else".into()),
        }
    }

    /// A `ui://` view the server serves, with the `_meta.ui` its resource
    /// carries in the listing and in the read, the read's winning; none when
    /// the server answers no document for the address.
    pub async fn view(&self, uri: &str) -> Result<Option<McpView>, String> {
        let (read, listed) = tokio::join!(self.read(uri, None), self.meta_of(uri));
        let read = read?;
        let listed = listed?.unwrap_or_default();
        let content = read
            .get("contents")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .find(|c| c.get("uri").and_then(Value::as_str) == Some(uri) && c.get("text").is_some());
        let Some(content) = content else {
            return Ok(None);
        };
        if content
            .get("mimeType")
            .and_then(Value::as_str)
            .is_some_and(|m| !m.is_empty() && m != VIEW_MIME)
        {
            return Ok(None);
        }
        let read_meta = content
            .get("_meta")
            .and_then(Value::as_object)
            .cloned()
            .unwrap_or_default();
        let mut meta = listed.clone();
        meta.extend(read_meta.clone());
        let mut ui = listed
            .get("ui")
            .and_then(Value::as_object)
            .cloned()
            .unwrap_or_default();
        if let Some(read_ui) = read_meta.get("ui").and_then(Value::as_object) {
            ui.extend(read_ui.clone());
        }
        let csp = ui.get("csp");
        Ok(Some(McpView {
            html: content
                .get("text")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_string(),
            csp: ViewCsp {
                connect_domains: origins(csp.and_then(|c| c.get("connectDomains"))),
                resource_domains: origins(csp.and_then(|c| c.get("resourceDomains"))),
                frame_domains: origins(csp.and_then(|c| c.get("frameDomains"))),
            },
            prefers_border: ui.get("prefersBorder").and_then(Value::as_bool),
            modes: view_modes(&meta),
        }))
    }

    /// The `_meta` the listing gives one resource.
    async fn meta_of(&self, uri: &str) -> Result<Option<Map<String, Value>>, String> {
        if let Some(listed) = &locked(&self.inner).listed_meta {
            return Ok(listed.get(uri).cloned());
        }
        let client = self.connected()?;
        let listed = client
            .list_all_resources()
            .await
            .map_err(|e| request_words(&e))?;
        let metas: HashMap<String, Map<String, Value>> = listed
            .into_iter()
            .filter_map(|resource| {
                let resource = serde_json::to_value(&resource).ok()?;
                Some((
                    resource.get("uri")?.as_str()?.to_string(),
                    resource.get("_meta")?.as_object()?.clone(),
                ))
            })
            .collect();
        let found = metas.get(uri).cloned();
        locked(&self.inner).listed_meta = Some(metas);
        Ok(found)
    }

    /// One call on the connected server. Every content kind the server
    /// answers is kept: text as text, pictures, audio and embedded resources
    /// as files through the run, a resource link as a link, and the
    /// structured content and the `_meta` beside them. A text longer than
    /// the model reads is cut, and the whole of it kept as a file. The
    /// forms the server asks for while the call runs, and its progress,
    /// reach the run; the signal cancels the call at the server.
    pub async fn call(
        &self,
        name: &str,
        args: Map<String, Value>,
        meta: Option<Map<String, Value>>,
        signal: &CancellationToken,
        run: &dyn RemoteRun,
    ) -> Result<McpCallResult, String> {
        let client = self.connected()?;
        let id = {
            let mut next = locked(&self.next_call);
            *next += 1;
            *next
        };
        let (forms, mut asked) = mpsc::unbounded_channel::<FormAsk>();
        locked(&self.running).push(Running {
            call: id,
            request: None,
            forms,
        });
        let answered = {
            let _running = OnDrop(|| locked(&self.running).retain(|r| r.call != id));
            self.send_call(&client, id, name, args, meta, signal, run, &mut asked)
                .await
        };
        let result = answered?;
        let mut content = Vec::new();
        let parts = result
            .get("content")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        for (i, part) in parts.iter().enumerate() {
            let file = format!("{name}-{}", i + 1);
            let text_of = |key: &str| part.get(key).and_then(Value::as_str).unwrap_or_default();
            match part.get("type").and_then(Value::as_str).unwrap_or_default() {
                "text" => {
                    let text = text_of("text");
                    if js::length(text) <= RESULT_CHARS {
                        content.push(Content::Text {
                            text: text.to_string(),
                        });
                        continue;
                    }
                    let whole = run
                        .keep(
                            text.as_bytes().to_vec(),
                            &format!("{file}.txt"),
                            "text/plain",
                        )
                        .await?;
                    content.push(Content::Text {
                        text: format!(
                            "{}\n[cut here; the whole text is kept as {file}.txt]",
                            js::slice(text, 0, RESULT_CHARS)
                        ),
                    });
                    content.push(whole);
                }
                "image" | "audio" => {
                    let media_type = text_of("mimeType");
                    content.push(
                        run.keep(
                            decode64(text_of("data")),
                            &file_name(&file, media_type),
                            media_type,
                        )
                        .await?,
                    );
                }
                "resource" => {
                    let resource = part.get("resource").cloned().unwrap_or(Value::Null);
                    let text = resource.get("text").and_then(Value::as_str);
                    let media_type = resource
                        .get("mimeType")
                        .and_then(Value::as_str)
                        .unwrap_or(if text.is_some() {
                            "text/plain"
                        } else {
                            "application/octet-stream"
                        })
                        .to_string();
                    let bytes = match text {
                        Some(text) => text.as_bytes().to_vec(),
                        None => decode64(
                            resource
                                .get("blob")
                                .and_then(Value::as_str)
                                .unwrap_or_default(),
                        ),
                    };
                    let uri = resource
                        .get("uri")
                        .and_then(Value::as_str)
                        .unwrap_or_default();
                    let named = resource_name(uri).unwrap_or_else(|| file_name(&file, &media_type));
                    content.push(run.keep(bytes, &named, &media_type).await?);
                }
                "resource_link" => content.push(Content::ResourceLink {
                    uri: text_of("uri").to_string(),
                    name: part
                        .get("title")
                        .or_else(|| part.get("name"))
                        .and_then(Value::as_str)
                        .map(str::to_string),
                }),
                kind => content.push(Content::Text {
                    text: format!(
                        "(a part of the kind \"{kind}\", which Hearthscale does not read)"
                    ),
                }),
            }
        }
        Ok(McpCallResult {
            content,
            structured: result
                .get("structuredContent")
                .and_then(Value::as_object)
                .cloned(),
            meta: result.get("_meta").and_then(Value::as_object).cloned(),
            is_error: result.get("isError").and_then(Value::as_bool) == Some(true),
            view: self.tool(name).and_then(|t| t.view),
        })
    }

    /// Sends one `tools/call` and waits for its answer, relaying its forms
    /// and its progress to the run meanwhile.
    #[allow(clippy::too_many_arguments)]
    async fn send_call(
        &self,
        client: &Client,
        call: u64,
        name: &str,
        args: Map<String, Value>,
        meta: Option<Map<String, Value>>,
        signal: &CancellationToken,
        run: &dyn RemoteRun,
        asked: &mut mpsc::UnboundedReceiver<FormAsk>,
    ) -> Result<Value, String> {
        let mut params = CallToolRequestParams::new(name.to_string());
        params.arguments = Some(args);
        let mut request_options = PeerRequestOptions::with_timeout(CALL_TIMEOUT);
        request_options.reset_timeout_on_progress = true;
        if let Some(meta) = meta {
            request_options = request_options.with_meta(RequestMetaObject(MetaObject(meta)));
        }
        let handle = client
            .send_request_with_option(
                ClientRequest::CallToolRequest(CallToolRequest::new(params)),
                request_options,
            )
            .await
            .map_err(|e| request_words(&e))?;
        let token = handle.progress_token.clone();
        let request = handle.id.clone();
        if let Some(running) = locked(&self.running).iter_mut().find(|r| r.call == call) {
            running.request = Some(request.clone());
        }
        let (progress, mut outputs) = mpsc::unbounded_channel::<String>();
        locked(&self.progress).insert(token.clone(), progress);
        let _progress = OnDrop(|| {
            locked(&self.progress).remove(&token);
        });
        let response = handle.await_response();
        tokio::pin!(response);
        let answered = loop {
            tokio::select! {
                answer = &mut response => break answer.map_err(|e| request_words(&e)),
                Some((form, reply)) = asked.recv() => {
                    let _ = reply.send(run.elicit(form).await);
                }
                Some(output) = outputs.recv() => run.progress(&output),
                () = signal.cancelled() => {
                    let _ = client
                        .send_notification(ClientNotification::CancelledNotification(
                            CancelledNotification::new(CancelledNotificationParam::new(
                                Some(request.clone()),
                                Some("the call was stopped".into()),
                            )),
                        ))
                        .await;
                    break Err("This operation was aborted".to_string());
                }
            }
        };
        match answered? {
            ServerResult::CallToolResult(result) => {
                Ok(serde_json::to_value(&result).unwrap_or(Value::Null))
            }
            _ => Err("the server answered tools/call with something else".into()),
        }
    }
}

/// Ends a client's connection, which closes its transport.
fn close_client(client: Arc<Client>) {
    client.cancellation_token().cancel();
}

/// The words of a bundled server whose entry did not finish evaluating in
/// time.
pub fn start_words() -> String {
    format!(
        "the server did not start within {} seconds",
        CONNECT_TIMEOUT.as_secs()
    )
}

/// A server's state in plain words, after its subject: "the connector
/// needs a sign-in".
pub fn state_words(state: ConnectorState) -> &'static str {
    match state {
        ConnectorState::Disabled => "is turned off",
        ConnectorState::Connecting => "is starting",
        ConnectorState::Connected => "is connected",
        ConnectorState::NeedsAuth => "needs a sign-in",
        ConnectorState::NeedsClientRegistration => "needs a registered client",
        ConnectorState::Failed => "failed",
        ConnectorState::Unavailable => "cannot run on this computer",
    }
}

fn decode64(text: &str) -> Vec<u8> {
    use base64::Engine;
    base64::engine::general_purpose::STANDARD
        .decode(text)
        .unwrap_or_default()
}

/// A file name for a part, with the extension its media type names.
fn file_name(base: &str, media_type: &str) -> String {
    let subtype = media_type
        .split('/')
        .nth(1)
        .and_then(|s| s.split(['+', ';']).next())
        .filter(|s| !s.is_empty());
    match subtype {
        Some(subtype) => format!("{base}.{subtype}"),
        None => base.to_string(),
    }
}

/// The last segment of a resource's URI, when it names a file.
fn resource_name(uri: &str) -> Option<String> {
    let last = uri.rsplit(['/', '\\']).next()?;
    let (_, ext) = last.rsplit_once('.')?;
    (!ext.is_empty() && ext.chars().all(|c| c.is_ascii_alphanumeric())).then(|| last.to_string())
}
