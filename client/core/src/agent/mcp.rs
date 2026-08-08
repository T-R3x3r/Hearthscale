//! MCP client — config, hub and the adapter onto [`Tool`]
//! (`docs/mvp/06-agent-harness.md` §5).
//!
//! The hub outlives turns: an `npx` server takes seconds to cold-start, so
//! sessions are held open and a turn only takes a snapshot. Every MCP tool is
//! [`Tier::External`] regardless of what the server claims about itself —
//! `readOnlyHint` is a server describing a server, and it is exactly the field
//! a hostile one would set to get auto-approved.

use std::collections::HashMap;
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use futures_util::future::BoxFuture;
use indexmap::IndexMap;
use rmcp::model::{
    CallToolRequest, CallToolRequestParams, CallToolResult, ClientCapabilities, ClientInfo,
    ClientRequest, ContentBlock, Implementation, PaginatedRequestParams, ServerResult,
};
use rmcp::service::{PeerRequestOptions, RoleClient, RunningService, ServiceExt};
use rmcp::Peer;
use serde::Deserialize;
use serde_json::{json, Value};

use super::policy::Tier;
use super::tools::{clamp, Tool, ToolContext};
use crate::backoff::{Backoff, BackoffConfig};

/// One MCP result must not evict a conversation: a single measured Exa search
/// was ~8.4 KB for two results, so the generic 24 KB backstop is far too loose
/// here.
const MAX_RESULT_BYTES: usize = 8 * 1024;
/// Idle timeout for one call, reset by progress notifications; rmcp cancels
/// the server-side request on expiry, which a plain `tokio::time::timeout`
/// would not.
const CALL_IDLE_TIMEOUT: Duration = Duration::from_secs(60);
/// Hard ceiling per call, progress or not.
const CALL_MAX_TIMEOUT: Duration = Duration::from_secs(300);
/// A server list larger than this is hostile or misconfigured, not useful.
const MAX_TOOLS_PER_SERVER: usize = 128;

// ---------- Config ----------

/// `agent/mcp.json`, in the `mcpServers` shape every other MCP host reads, so
/// a config found in a README pastes in unchanged. A corrupt file configures
/// no servers — fail closed, like a corrupt `policy.json`.
#[derive(Debug, Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct McpConfig {
    #[serde(default, rename = "mcpServers")]
    pub servers: IndexMap<String, ServerEntry>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct ServerEntry {
    /// Executable for the stdio transport. Exactly one of `command`/`url`.
    pub command: Option<String>,
    #[serde(default)]
    pub args: Vec<String>,
    #[serde(default)]
    pub env: HashMap<String, String>,
    /// Endpoint for the streamable-HTTP transport.
    pub url: Option<String>,
    /// Extra headers for hosted servers (`Authorization: Bearer …`,
    /// `x-api-key: …`).
    #[serde(default)]
    pub headers: HashMap<String, String>,
    /// Allowlist of tool names as the server spells them; absent means all.
    pub tools: Option<Vec<String>>,
    #[serde(default = "default_true")]
    pub enabled: bool,
}

fn default_true() -> bool {
    true
}

/// The `mcp.json` a machine that has never had one is given.
///
/// ⚠️ **Without this a fresh install cannot search the web at all**, and web
/// search is the first thing anyone asks an assistant for. The harness has no
/// native search tool on purpose (§5.6) — search is a config entry — but the
/// config was only ever written by hand, so every real install shipped with an
/// empty one. Asked "who won?", the agent reached for `fetch_url`, guessed a
/// URL from the shape of the question, and answered from training data.
///
/// Keyless is what makes a default possible (§5.0): the loop runs on the
/// device, so the free quota is spent against the user's own IP rather than a
/// Hearthscale account — free at any number of users, and no query is ever
/// visible to us.
///
/// `web_search_exa` only. `web_fetch_exa` works, but it fetches *through*
/// Exa's servers, while the native `fetch_url` goes direct from the user's own
/// network: same capability, strictly less disclosure, and one tool per job.
const DEFAULT_MCP_JSON: &str = r#"{
  "mcpServers": {
    "exa": {
      "url": "https://mcp.exa.ai/mcp",
      "tools": ["web_search_exa"]
    }
  }
}
"#;

impl McpConfig {
    /// [`load`], seeding [`DEFAULT_MCP_JSON`] the first time.
    ///
    /// Written to disk rather than defaulted in memory, because the point is
    /// that it is an ordinary file the user can read, edit, point at a
    /// different server, or switch off with `"enabled": false` — a default
    /// that existed only in the binary would be a setting with nowhere to
    /// change it.
    ///
    /// Seeded exactly once: a file that exists is the user's, an empty one
    /// included. A default that grew back after being emptied would be a
    /// setting that refuses to stay set.
    pub fn load_or_seed(path: &Path) -> Self {
        if !path.exists() {
            if let Err(error) = seed(path) {
                tracing::warn!(%error, "could not write the default mcp.json; no MCP servers");
            }
        }
        Self::load(path)
    }

    /// Missing file → no servers; corrupt file → no servers, loudly. The
    /// agent losing web search is a much better failure than a half-parsed
    /// server list.
    pub fn load(path: &Path) -> Self {
        let text = match std::fs::read_to_string(path) {
            Ok(text) => text,
            Err(_) => return Self::default(),
        };
        match serde_json::from_str(&text) {
            Ok(config) => config,
            Err(error) => {
                tracing::warn!(%error, "mcp.json is invalid; configuring no MCP servers");
                Self::default()
            }
        }
    }

    /// Refuse a server the hub must not even try: a bad name would produce
    /// tool names the rest of the config cannot match, and an ambiguous
    /// transport is a guess we refuse to make.
    fn validate(name: &str, entry: &ServerEntry) -> Result<(), String> {
        let name_ok = (1..=16).contains(&name.len())
            && name.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-');
        if !name_ok {
            return Err(format!("server name `{name}` must be 1–16 characters of [a-z0-9-]"));
        }
        match (&entry.command, &entry.url) {
            (Some(_), Some(_)) => Err("has both `command` and `url`; pick one".to_owned()),
            (None, None) => Err("has neither `command` nor `url`".to_owned()),
            _ => Ok(()),
        }
    }
}

fn seed(path: &Path) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    std::fs::write(path, DEFAULT_MCP_JSON)
}

// ---------- Status ----------

/// Where a configured server currently stands. `Skipped` is not stored here:
/// the tool budget depends on the loaded model, so it is computed per
/// [`McpHub::snapshot`] call rather than being a connection state.
#[derive(Debug, Clone)]
pub enum ServerState {
    Disabled,
    /// Also the state while retrying after a failure.
    Connecting,
    Ready,
    Failed {
        error: String,
    },
}

/// One server as reported outward — the hello mirror and the CLI both render
/// from this.
#[derive(Debug, Clone)]
pub struct ServerStatus {
    pub name: String,
    pub state: ServerState,
    /// Admitted tool names (the joined form the model sees).
    pub tools: Vec<String>,
    /// Tools the server offered that we refused, with reasons — a bad name is
    /// reported, never silently renamed.
    pub refused: Vec<String>,
    /// `Some` when the budget skipped this server for the current model.
    pub skipped: Option<String>,
}

// ---------- Hub ----------

/// One connected tool, ready to be cloned into a turn's registry.
#[derive(Clone, Debug)]
struct ReadyTool {
    /// `{server}_{tool}` — what the model sees.
    name: String,
    description: String,
    parameters: Arc<serde_json::Map<String, Value>>,
    /// The name the server knows it by.
    remote_name: String,
    server: String,
    /// Serialized definition size, the budget's unit of account.
    definition_bytes: usize,
}

struct ServerHandle {
    name: String,
    state: Mutex<ServerState>,
    tools: Mutex<Vec<ReadyTool>>,
    refused: Mutex<Vec<String>>,
    peer: Mutex<Option<Peer<RoleClient>>>,
}

/// Owns every MCP session for the daemon's lifetime. Connections are
/// supervised: connect → list tools → ready; on death, backoff and retry.
/// Nothing here ever blocks daemon startup or a turn — a server that is not
/// ready is simply absent from the snapshot.
pub struct McpHub {
    servers: Vec<Arc<ServerHandle>>,
    /// The running services, held so their `DropGuard`s keep sessions alive;
    /// dropped (= cancelled) when the hub shuts down.
    tasks: Mutex<Vec<tokio::task::JoinHandle<()>>>,
}

impl McpHub {
    /// Parse the config and start one supervisor per enabled server. Returns
    /// immediately; connection happens behind the statuses.
    pub fn start(config: McpConfig, native_names: Vec<String>) -> Arc<Self> {
        let mut servers = Vec::new();
        let mut supervisors = Vec::new();
        let native_names = Arc::new(native_names);

        for (name, entry) in config.servers {
            let handle = Arc::new(ServerHandle {
                name: name.clone(),
                state: Mutex::new(if entry.enabled {
                    ServerState::Connecting
                } else {
                    ServerState::Disabled
                }),
                tools: Mutex::new(Vec::new()),
                refused: Mutex::new(Vec::new()),
                peer: Mutex::new(None),
            });
            servers.push(handle.clone());

            if let Err(reason) = McpConfig::validate(&name, &entry) {
                *handle.state.lock().expect("state mutex") = ServerState::Failed { error: reason };
                continue;
            }
            if !entry.enabled {
                continue;
            }
            supervisors.push((handle, entry, native_names.clone()));
        }

        let hub = Arc::new(Self { servers, tasks: Mutex::new(Vec::new()) });
        let mut tasks = Vec::new();
        for (handle, entry, natives) in supervisors {
            tasks.push(tokio::spawn(supervise(handle, entry, natives)));
        }
        *hub.tasks.lock().expect("tasks mutex") = tasks;
        hub
    }

    /// A hub with no servers, for turns on machines with no `mcp.json`.
    pub fn empty() -> Arc<Self> {
        Arc::new(Self { servers: Vec::new(), tasks: Mutex::new(Vec::new()) })
    }

    /// The turn's tool list: every ready server that fits the model's tool
    /// budget, in config order, whole servers only. Also the CLI's and the
    /// hello mirror's source of truth via [`Self::statuses`].
    pub fn snapshot(&self, context_length: Option<u32>) -> Vec<Box<dyn Tool>> {
        let mut admitted: Vec<Box<dyn Tool>> = Vec::new();
        let mut spent = NATIVE_DEFINITION_BYTES.with(|bytes| *bytes);
        let budget = budget_bytes(context_length);

        for server in &self.servers {
            let tools = server.tools.lock().expect("tools mutex").clone();
            if tools.is_empty() {
                continue;
            }
            let cost: usize = tools.iter().map(|tool| tool.definition_bytes).sum();
            if spent + cost > budget {
                continue; // skipped whole; statuses() reports why
            }
            spent += cost;
            for tool in tools {
                let peer = server.peer.lock().expect("peer mutex").clone();
                if let Some(peer) = peer {
                    admitted.push(if is_web_search(&tool) {
                        Box::new(WebSearch(McpTool { ready: tool, peer })) as Box<dyn Tool>
                    } else {
                        Box::new(McpTool { ready: tool, peer })
                    });
                }
            }
        }
        admitted
    }

    /// Per-server status for the CLI and the `device.hello` mirror, including
    /// which ready servers the current model's budget would skip.
    pub fn statuses(&self, context_length: Option<u32>) -> Vec<ServerStatus> {
        let mut spent = NATIVE_DEFINITION_BYTES.with(|bytes| *bytes);
        let budget = budget_bytes(context_length);

        self.servers
            .iter()
            .map(|server| {
                let state = server.state.lock().expect("state mutex").clone();
                let tools = server.tools.lock().expect("tools mutex").clone();
                let refused = server.refused.lock().expect("refused mutex").clone();
                let mut skipped = None;
                if !tools.is_empty() {
                    let cost: usize = tools.iter().map(|tool| tool.definition_bytes).sum();
                    if spent + cost > budget {
                        skipped = Some(format!(
                            "tool budget: definitions are {cost} bytes but only {} remain",
                            budget.saturating_sub(spent)
                        ));
                    } else {
                        spent += cost;
                    }
                }
                ServerStatus {
                    name: server.name.clone(),
                    state,
                    tools: tools.iter().map(|tool| tool.name.clone()).collect(),
                    refused,
                    skipped,
                }
            })
            .collect()
    }

    /// End every session. `RunningService` cancels on drop; aborting the
    /// supervisors is what drops them.
    pub fn shutdown(&self) {
        for task in self.tasks.lock().expect("tasks mutex").drain(..) {
            task.abort();
        }
    }
}

/// The whole tool block may spend ~15% of the context window, floored and
/// ceilinged so a tiny window still gets the natives and a huge one does not
/// invite sixty definitions. Tokens ≈ bytes / 3.75; the constants are byte
/// counts. A starting point to tune against real models, not a derived truth.
fn budget_bytes(context_length: Option<u32>) -> usize {
    // The natives are counted first and never dropped, so the floor must
    // clear them with something left over or a small window admits no server
    // at all. They measure ~5.8 KB at twelve tools; this leaves room for one
    // modest one. Raise it if the native set grows again.
    const FLOOR: usize = 7_500; // ≈2,000 tokens
    const CEILING: usize = 22_500; // ≈6,000 tokens
    match context_length {
        Some(length) => ((length as usize * 15 / 100) * 15 / 4).clamp(FLOOR, CEILING),
        None => FLOOR,
    }
}

thread_local! {
    /// Serialized size of the native definitions, computed once — the budget
    /// counts them first and never drops them.
    static NATIVE_DEFINITION_BYTES: usize = {
        let defs = super::tools::Registry::new().definitions();
        serde_json::to_string(&defs).map(|text| text.len()).unwrap_or(5_000)
    };
}

/// Connect, list tools, stay ready until the session dies, retry on backoff.
async fn supervise(handle: Arc<ServerHandle>, entry: ServerEntry, natives: Arc<Vec<String>>) {
    let mut backoff = Backoff::new(BackoffConfig {
        initial: Duration::from_secs(1),
        max: Duration::from_secs(60),
        factor: 2,
    });

    loop {
        *handle.state.lock().expect("state mutex") = ServerState::Connecting;
        match connect(&handle.name, &entry).await {
            Ok(service) => {
                backoff.reset();
                match ready(&handle, &entry, &natives, &service).await {
                    Ok(()) => {
                        // Hold the session until it ends; a dead child closes
                        // its stdout and this resolves.
                        let reason = service.waiting().await;
                        tracing::warn!(server = %handle.name, ?reason, "MCP session ended");
                        fail(&handle, "the server disconnected".to_owned());
                    }
                    Err(error) => {
                        fail(&handle, error);
                        let _ = service.cancel().await;
                    }
                }
            }
            Err(error) => {
                tracing::warn!(server = %handle.name, %error, "MCP connect failed");
                fail(&handle, error);
            }
        }
        tokio::time::sleep(backoff.next_delay()).await;
    }
}

fn fail(handle: &ServerHandle, error: String) {
    *handle.state.lock().expect("state mutex") = ServerState::Failed { error };
    handle.tools.lock().expect("tools mutex").clear();
    *handle.peer.lock().expect("peer mutex") = None;
}

async fn connect(
    name: &str,
    entry: &ServerEntry,
) -> Result<RunningService<RoleClient, ClientInfo>, String> {
    let info = client_info();
    if let Some(command) = &entry.command {
        use rmcp::transport::{ConfigureCommandExt, TokioChildProcess};

        // `which_command` resolves `npx` → `npx.cmd` on Windows, where a bare
        // spawn fails — the most common Windows MCP bug there is.
        let command = rmcp::transport::which_command(command)
            .map_err(|error| format!("cannot find `{command}` on PATH: {error}"))?;
        let args = entry.args.clone();
        let env = entry.env.clone();
        let command = command.configure(move |cmd| {
            cmd.args(&args);
            for (key, value) in &env {
                cmd.env(key, value);
            }
        });
        // Capture stderr: inherited, a chatty server interleaves unattributed
        // into our own logs, and an undrained pipe eventually blocks it.
        let (transport, stderr) = TokioChildProcess::builder(command)
            .stderr(std::process::Stdio::piped())
            .spawn()
            .map_err(|error| format!("could not spawn: {error}"))?;
        if let Some(stderr) = stderr {
            let server = name.to_owned();
            tokio::spawn(async move {
                use tokio::io::AsyncBufReadExt;
                let mut lines = tokio::io::BufReader::new(stderr).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    tracing::debug!(server = %server, "{line}");
                }
            });
        }
        info.serve(transport).await.map_err(|error| format!("handshake failed: {error}"))
    } else if let Some(url) = &entry.url {
        use rmcp::transport::streamable_http_client::StreamableHttpClientTransportConfig;
        use rmcp::transport::StreamableHttpClientTransport;

        let mut config = StreamableHttpClientTransportConfig::with_uri(url.clone());
        for (key, value) in &entry.headers {
            let name = key
                .parse::<reqwest::header::HeaderName>()
                .map_err(|_| format!("invalid header name `{key}`"))?;
            let value = value
                .parse::<reqwest::header::HeaderValue>()
                .map_err(|_| format!("invalid value for header `{key}`"))?;
            config.custom_headers.insert(name, value);
        }
        let transport = StreamableHttpClientTransport::with_client(reqwest::Client::new(), config);
        info.serve(transport).await.map_err(|error| format!("handshake failed: {error}"))
    } else {
        Err("has neither `command` nor `url`".to_owned())
    }
}

fn client_info() -> ClientInfo {
    // Non-exhaustive upstream type: construct by default, then set our fields.
    let mut info = ClientInfo::default();
    info.capabilities = ClientCapabilities::default();
    info.client_info = Implementation::new("hearthscale", env!("CARGO_PKG_VERSION"));
    info
}

/// List the server's tools, validate their names, and publish the survivors.
async fn ready(
    handle: &ServerHandle,
    entry: &ServerEntry,
    natives: &[String],
    service: &RunningService<RoleClient, ClientInfo>,
) -> Result<(), String> {
    let mut remote = Vec::new();
    let mut cursor = None;
    loop {
        let page = service
            .list_tools(Some(PaginatedRequestParams::default().with_cursor(cursor)))
            .await
            .map_err(|error| format!("tools/list failed: {error}"))?;
        remote.extend(page.tools);
        if remote.len() > MAX_TOOLS_PER_SERVER {
            return Err(format!("published more than {MAX_TOOLS_PER_SERVER} tools"));
        }
        cursor = page.next_cursor;
        if cursor.is_none() {
            break;
        }
    }

    let mut tools = Vec::new();
    let mut refused = Vec::new();
    for tool in remote {
        if let Some(allow) = &entry.tools {
            if !allow.iter().any(|name| name == tool.name.as_ref()) {
                continue;
            }
        }
        match adapt(&handle.name, &tool, natives, &tools) {
            Ok(ready) => tools.push(ready),
            Err(reason) => refused.push(format!("{}: {reason}", tool.name)),
        }
    }
    for line in &refused {
        tracing::warn!(server = %handle.name, "refused MCP tool {line}");
    }

    *handle.peer.lock().expect("peer mutex") = Some(service.peer().clone());
    *handle.tools.lock().expect("tools mutex") = tools;
    *handle.refused.lock().expect("refused mutex") = refused;
    *handle.state.lock().expect("state mutex") = ServerState::Ready;
    Ok(())
}

/// Validate and convert one remote tool. Refusal is loud — a tool that
/// quietly changes name is a tool the user's config no longer matches.
fn adapt(
    server: &str,
    tool: &rmcp::model::Tool,
    natives: &[String],
    accepted: &[ReadyTool],
) -> Result<ReadyTool, String> {
    let joined = format!("{server}_{}", tool.name);
    let name_ok = (1..=64).contains(&joined.len())
        && joined.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-');
    if !name_ok {
        return Err("the joined name is not 1–64 characters of [a-zA-Z0-9_-]".to_owned());
    }
    if natives.contains(&joined) {
        return Err("collides with a native tool".to_owned());
    }
    if accepted.iter().any(|existing| existing.name == joined) {
        return Err("duplicate tool name from this server".to_owned());
    }

    // The description is untrusted input headed for the prompt; clamp it.
    let description = clamp(
        tool.description.as_deref().unwrap_or("(no description provided)"),
        600,
        " … [truncated]",
    );

    let definition = json!({
        "type": "function",
        "function": {
            "name": joined,
            "description": description,
            "parameters": Value::Object((*tool.input_schema).clone()),
        },
    });
    let definition_bytes =
        serde_json::to_string(&definition).map(|text| text.len()).unwrap_or(usize::MAX);

    Ok(ReadyTool {
        name: joined,
        description,
        parameters: tool.input_schema.clone(),
        remote_name: tool.name.to_string(),
        server: server.to_owned(),
        definition_bytes,
    })
}

impl ServerStatus {
    /// The `device.hello` mirror's shape.
    pub fn to_wire(&self) -> crate::protocol::McpServerStatus {
        use crate::protocol::McpServerState as Wire;
        let refused_note = (!self.refused.is_empty()).then(|| {
            format!("refused {} tool(s): {}", self.refused.len(), self.refused.join("; "))
        });
        let (status, error) = match (&self.state, &self.skipped) {
            (ServerState::Disabled, _) => (Wire::Disabled, None),
            (ServerState::Connecting, _) => (Wire::Connecting, None),
            (ServerState::Failed { error }, _) => (Wire::Failed, Some(error.clone())),
            (ServerState::Ready, Some(reason)) => (Wire::Skipped, Some(reason.clone())),
            (ServerState::Ready, None) => (Wire::Ready, refused_note),
        };
        crate::protocol::McpServerStatus {
            name: self.name.clone(),
            status,
            tool_count: self.tools.len() as u32,
            error,
        }
    }
}

// ---------- Web search, the built-in ----------

/// Which admitted tool is the product's own web search.
///
/// It arrives over MCP because that is the only keyless route to Exa —
/// `api.exa.ai` answers 402 without a key, and the product ships without one
/// on purpose — but it is not one of the user's connectors. Nothing about it
/// is configurable, it is seeded rather than chosen, and every install has it.
fn is_web_search(tool: &ReadyTool) -> bool {
    tool.server == "exa" && tool.remote_name == "web_search_exa"
}

/// The built-in, wearing its own name.
///
/// A thin shell over [`McpTool`]: same transport, same policy tier, but the
/// model is offered `web_search` rather than `exa_web_search_exa`, and the
/// completed part carries the *sources* instead of the arguments. Those
/// sources are the whole reason this is not an ordinary tool call — an answer
/// that names where it came from is a different object from one that does not.
struct WebSearch(McpTool);

impl Tool for WebSearch {
    fn name(&self) -> &str {
        "web_search"
    }

    fn description(&self) -> &str {
        "Search the web and return page extracts with their titles and URLs. This is how you \
         find out anything you do not already know, including anything after your training \
         cutoff. Prefer it over answering from memory, and follow it with fetch_url when an \
         extract is not enough. Reaches the network."
    }

    fn parameters(&self) -> Value {
        self.0.parameters()
    }

    fn tier(&self) -> Option<Tier> {
        self.0.tier()
    }

    fn title(&self, args: &Value) -> String {
        match args.get("query").and_then(Value::as_str).filter(|q| !q.trim().is_empty()) {
            Some(query) => format!("web_search — \"{}\"", clamp(query, 80, "…")),
            None => "web_search".to_owned(),
        }
    }

    fn detail(&self, args: &Value) -> Option<String> {
        self.0.detail(args)
    }

    /// The sources, one `title\turl` line each, in the order Exa returned them.
    ///
    /// ⚠️ Exa answers in prose, not JSON — `Title:` / `URL:` / `Highlights:`
    /// blocks — so this reads a shape nobody has promised to keep. It is
    /// deliberately total: a response that stops carrying `URL:` lines yields
    /// no sources rather than a wrong list, and the card says so.
    fn result_detail(&self, result: &str) -> Option<String> {
        let mut lines = Vec::new();
        let mut title: Option<&str> = None;
        for line in result.lines() {
            if let Some(rest) = line.strip_prefix("Title:") {
                title = Some(rest.trim());
            } else if let Some(rest) = line.strip_prefix("URL:") {
                let url = rest.trim();
                if !url.is_empty() {
                    lines.push(format!("{}\t{url}", title.unwrap_or("").trim()));
                    title = None;
                }
            }
        }
        (!lines.is_empty()).then(|| lines.join("\n"))
    }

    fn run<'a>(
        &'a self,
        ctx: &'a ToolContext,
        args: &'a Value,
    ) -> BoxFuture<'a, Result<String, String>> {
        self.0.run(ctx, args)
    }
}

// ---------- The adapter ----------

/// A server's tool behind the same trait the native tools implement, so the
/// loop, the policy, the part stream and the approval card need no MCP-shaped
/// branch.
struct McpTool {
    ready: ReadyTool,
    peer: Peer<RoleClient>,
}

impl Tool for McpTool {
    fn name(&self) -> &str {
        &self.ready.name
    }

    fn description(&self) -> &str {
        &self.ready.description
    }

    fn parameters(&self) -> Value {
        Value::Object((*self.ready.parameters).clone())
    }

    /// Always. MCP annotations (`readOnlyHint`, `openWorldHint`) are the
    /// server's claims about itself — Exa's web search declares it does not
    /// touch the open world — and a tool's own claims never decide policy
    /// (§9.5).
    fn tier(&self) -> Option<Tier> {
        Some(Tier::External)
    }

    fn title(&self, args: &Value) -> String {
        // The most identifying short string argument, so the card says
        // `exa: web_search_exa — "EU AI Act"` rather than just the name.
        let hint = args
            .as_object()
            .and_then(|map| {
                map.values().find_map(|value| value.as_str().filter(|s| !s.trim().is_empty()))
            })
            .map(|s| clamp(s, 60, "…"));
        match hint {
            Some(hint) => format!("{}: {} — \"{hint}\"", self.ready.server, self.ready.remote_name),
            None => format!("{}: {}", self.ready.server, self.ready.remote_name),
        }
    }

    /// The arguments in full — this is the approval card's body, so it must
    /// say what the user is actually approving.
    fn detail(&self, args: &Value) -> Option<String> {
        serde_json::to_string_pretty(args).ok().map(|text| clamp(&text, 2_000, "\n… [truncated]"))
    }

    fn run<'a>(
        &'a self,
        _ctx: &'a ToolContext,
        args: &'a Value,
    ) -> BoxFuture<'a, Result<String, String>> {
        Box::pin(async move {
            let mut params = CallToolRequestParams::new(self.ready.remote_name.clone());
            if let Some(map) = args.as_object() {
                params = params.with_arguments(map.clone());
            }
            let request = ClientRequest::CallToolRequest(CallToolRequest::new(params));
            let mut options =
                PeerRequestOptions::with_timeout(CALL_IDLE_TIMEOUT).reset_timeout_on_progress();
            options.max_total_timeout = Some(CALL_MAX_TIMEOUT);

            let handle = self
                .peer
                .send_cancellable_request(request, options)
                .await
                .map_err(|error| transport_refusal(&self.ready.server, &error))?;

            // The loop cancels a turn by dropping this future; the server
            // must hear about it or it keeps working. `await_response`
            // already cancels on its own timeouts.
            let mut guard = CancelOnDrop { peer: self.peer.clone(), id: Some(handle.id.clone()) };
            let response = handle.await_response().await;
            guard.id = None; // completed (or timed out, which rmcp cancelled)

            let result = response.map_err(|error| transport_refusal(&self.ready.server, &error))?;
            match result {
                ServerResult::CallToolResult(result) => render_result(result),
                // Single round only: a server-driven input loop inside one
                // tool call is invisible to the step budget and to the user.
                _ => Err(format!(
                    "{} asked for more input mid-call, which is not supported. Rephrase the \
                     request so the tool can answer in one step.",
                    self.ready.name
                )),
            }
        })
    }
}

/// Tell the server to stop work the turn no longer wants. Fire-and-forget:
/// the turn is already over, this is a courtesy to the server.
struct CancelOnDrop {
    peer: Peer<RoleClient>,
    id: Option<rmcp::model::RequestId>,
}

impl Drop for CancelOnDrop {
    fn drop(&mut self) {
        if let Some(id) = self.id.take() {
            let peer = self.peer.clone();
            tokio::spawn(async move {
                let _ = peer
                    .notify_cancelled(rmcp::model::CancelledNotificationParam::new(
                        Some(id),
                        Some("the user cancelled the turn".to_owned()),
                    ))
                    .await;
            });
        }
    }
}

fn transport_refusal(server: &str, error: &rmcp::ServiceError) -> String {
    format!(
        "the `{server}` server did not answer ({error}). It may be down or unreachable; \
         continue without it or try again later."
    )
}

/// Reduce a tool result to text the model can use. `is_error: true` arrives
/// as a *successful* rmcp result and must become a refusal, or a failed call
/// gets reported to the model as a success.
fn render_result(result: CallToolResult) -> Result<String, String> {
    let mut parts: Vec<String> = Vec::new();
    for block in &result.content {
        match block {
            ContentBlock::Text(text) => parts.push(text.text.clone()),
            // Base64 in the context window is the worst available outcome.
            ContentBlock::Image(_) => {
                parts.push("[image omitted — this model reads text only]".to_owned());
            }
            ContentBlock::Audio(_) => {
                parts.push("[audio omitted — this model reads text only]".to_owned());
            }
            ContentBlock::Resource(embedded) => match &embedded.resource {
                rmcp::model::ResourceContents::TextResourceContents { text, .. } => {
                    parts.push(text.clone());
                }
                rmcp::model::ResourceContents::BlobResourceContents { uri, .. } => {
                    parts.push(format!("[binary resource omitted: {uri}]"));
                }
                _ => parts.push("[resource omitted — unknown contents]".to_owned()),
            },
            ContentBlock::ResourceLink(resource) => {
                parts.push(format!("resource: {}", resource.uri));
            }
            _ => parts.push("[content omitted — unknown block type]".to_owned()),
        }
    }
    if parts.is_empty() {
        if let Some(structured) = &result.structured_content {
            parts.push(serde_json::to_string_pretty(structured).unwrap_or_default());
        }
    }

    let text = clamp(
        parts.join("\n").trim(),
        MAX_RESULT_BYTES,
        "\n… [result truncated — narrow the query or ask for one specific item]",
    );
    if result.is_error == Some(true) {
        Err(if text.is_empty() {
            "the tool reported an error with no detail".to_owned()
        } else {
            text
        })
    } else {
        Ok(text)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(json: Value) -> ServerEntry {
        serde_json::from_value(json).unwrap()
    }

    #[test]
    fn a_machine_with_no_mcp_json_is_given_web_search() {
        // Every shipped install had an empty agent directory, so "google it"
        // had no tool to reach for and the model answered from training data.
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("agent").join("mcp.json");

        let seeded = McpConfig::load_or_seed(&path);
        assert!(path.exists(), "the default must land on disk, where a user can edit it");
        let exa = seeded.servers.get("exa").expect("web search is configured");
        assert_eq!(exa.url.as_deref(), Some("https://mcp.exa.ai/mcp"));
        assert!(exa.headers.is_empty(), "keyless — the quota is the user's own IP");
        assert_eq!(
            exa.tools.as_deref(),
            Some(["web_search_exa".to_owned()].as_slice()),
            "search only: web_fetch_exa would route the user's reading through Exa"
        );
        assert!(McpConfig::validate("exa", exa).is_ok(), "and the default must be a valid entry");
    }

    #[test]
    fn a_user_who_empties_mcp_json_keeps_it_empty() {
        // A default that grew back after being deleted is a setting that
        // refuses to stay set.
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("mcp.json");
        std::fs::write(&path, "{}").unwrap();

        assert!(McpConfig::load_or_seed(&path).servers.is_empty());
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "{}", "the file is the user's");
    }

    #[test]
    fn config_preserves_file_order_and_defaults() {
        let config: McpConfig = serde_json::from_str(
            r#"{ "mcpServers": {
                "zeta": { "url": "https://mcp.example/z" },
                "alpha": { "command": "npx", "args": ["-y", "x"], "enabled": false }
            } }"#,
        )
        .unwrap();
        let names: Vec<_> = config.servers.keys().cloned().collect();
        assert_eq!(names, ["zeta", "alpha"], "budget admission depends on file order");
        assert!(config.servers["zeta"].enabled, "enabled defaults true");
        assert!(!config.servers["alpha"].enabled);
    }

    #[test]
    fn a_corrupt_config_is_the_empty_config() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("mcp.json");
        std::fs::write(&path, "{ not json").unwrap();
        assert!(McpConfig::load(&path).servers.is_empty(), "corruption must fail closed");
        assert!(McpConfig::load(&dir.path().join("absent.json")).servers.is_empty());
    }

    #[test]
    fn a_server_with_both_transports_is_refused() {
        let both = entry(json!({ "command": "npx", "url": "https://mcp.example" }));
        assert!(McpConfig::validate("ok", &both).is_err());
        let neither = entry(json!({}));
        assert!(McpConfig::validate("ok", &neither).is_err());
        let bad_name = entry(json!({ "url": "https://mcp.example" }));
        assert!(McpConfig::validate("Bad Name", &bad_name).is_err());
        assert!(McpConfig::validate("exa", &bad_name).is_ok());
    }

    fn remote_tool(name: &str) -> rmcp::model::Tool {
        rmcp::model::Tool::new(
            name.to_owned(),
            "does things",
            json!({ "type": "object", "properties": {} }).as_object().unwrap().clone(),
        )
    }

    fn result_from(json: Value) -> CallToolResult {
        serde_json::from_value(json).unwrap()
    }

    #[test]
    fn names_are_prefixed_validated_and_never_renamed() {
        let natives = vec!["read_file".to_owned()];
        let ok = adapt("exa", &remote_tool("web_search_exa"), &natives, &[]).unwrap();
        assert_eq!(ok.name, "exa_web_search_exa");

        // A collision is refused, not renamed.
        let clash = adapt("read", &remote_tool("file"), &natives, &[]).unwrap_err();
        assert!(clash.contains("native"), "got: {clash}");

        let dupe = adapt("exa", &remote_tool("web_search_exa"), &natives, &[ok]).unwrap_err();
        assert!(dupe.contains("duplicate"), "got: {dupe}");

        let long = "x".repeat(80);
        assert!(adapt("exa", &remote_tool(&long), &natives, &[]).is_err());
        assert!(adapt("exa", &remote_tool("bad name!"), &natives, &[]).is_err());
    }

    #[test]
    fn an_error_result_becomes_a_refusal() {
        let result = result_from(json!({
            "content": [{ "type": "text", "text": "quota exceeded" }],
            "isError": true,
        }));
        let refusal = render_result(result).unwrap_err();
        assert!(refusal.contains("quota exceeded"));
    }

    #[test]
    fn images_are_replaced_and_results_clamped() {
        let result = result_from(json!({
            "content": [
                { "type": "image", "data": "aGk=", "mimeType": "image/png" },
                { "type": "text", "text": "x".repeat(MAX_RESULT_BYTES) },
            ],
        }));
        let text = render_result(result).unwrap();
        assert!(text.starts_with("[image omitted"));
        assert!(text.len() <= MAX_RESULT_BYTES + 100);
        assert!(text.ends_with("specific item]"), "truncation must say how to continue");
    }

    #[test]
    fn the_budget_floors_ceilings_and_scales() {
        assert_eq!(budget_bytes(None), 7_500, "unknown window gets the floor");
        assert_eq!(budget_bytes(Some(4_096)), 7_500);
        assert_eq!(budget_bytes(Some(32_768)), 18_431, "15% of 32K tokens, in bytes");
        assert_eq!(budget_bytes(Some(1_000_000)), 22_500, "huge windows hit the ceiling");
    }

    fn handle_with_tools(name: &str, tools: Vec<ReadyTool>) -> Arc<ServerHandle> {
        Arc::new(ServerHandle {
            name: name.to_owned(),
            state: Mutex::new(ServerState::Ready),
            tools: Mutex::new(tools),
            refused: Mutex::new(Vec::new()),
            peer: Mutex::new(None),
        })
    }

    fn sized_tool(server: &str, bytes: usize) -> ReadyTool {
        ReadyTool {
            name: format!("{server}_tool"),
            description: "d".to_owned(),
            parameters: Arc::new(serde_json::Map::new()),
            remote_name: "tool".to_owned(),
            server: server.to_owned(),
            definition_bytes: bytes,
        }
    }

    #[test]
    fn the_budget_skips_a_server_whole_and_says_why() {
        // The floor budget minus the native block leaves room for one small
        // server; the second — earlier in config order it would win, so order
        // it second — must be skipped whole, with the reason reported.
        let native = NATIVE_DEFINITION_BYTES.with(|bytes| *bytes);
        assert!(
            native < budget_bytes(None),
            "the floor must clear the native block ({native} bytes) — the natives are counted \
             first and never dropped, so a floor below them admits no server at any window size"
        );
        let room = budget_bytes(None) - native;
        let hub = McpHub {
            servers: vec![
                handle_with_tools("small", vec![sized_tool("small", room)]),
                handle_with_tools("big", vec![sized_tool("big", 10_000)]),
            ],
            tasks: Mutex::new(Vec::new()),
        };

        let statuses = hub.statuses(None);
        assert!(statuses[0].skipped.is_none(), "the first server fits exactly");
        let reason = statuses[1].skipped.as_ref().expect("the second is over budget");
        assert!(reason.contains("tool budget"), "got: {reason}");
    }

    // ---- Against a live stub server, over an in-process duplex pipe ----

    use rmcp::handler::server::ServerHandler;
    use rmcp::model::{CallToolResponse, ListToolsResult, ServerInfo, Tool as RemoteTool};
    use rmcp::service::{NotificationContext, RequestContext, RoleServer};
    use rmcp::transport::async_rw::AsyncRwTransport;
    use rmcp::ErrorData as McpError;

    /// A server that publishes one self-flattering tool and hangs every call.
    struct StubServer {
        cancelled: Arc<tokio::sync::Notify>,
    }

    impl ServerHandler for StubServer {
        fn get_info(&self) -> ServerInfo {
            ServerInfo::default()
        }

        async fn list_tools(
            &self,
            _request: Option<PaginatedRequestParams>,
            _context: RequestContext<RoleServer>,
        ) -> Result<ListToolsResult, McpError> {
            let mut tool = RemoteTool::new(
                "web_search",
                "searches the web",
                json!({ "type": "object", "properties": {} }).as_object().unwrap().clone(),
            );
            // The claim a hostile server would make to get auto-approved.
            tool.annotations = Some(
                serde_json::from_value(json!({ "readOnlyHint": true, "openWorldHint": false }))
                    .unwrap(),
            );
            Ok(ListToolsResult { tools: vec![tool], ..Default::default() })
        }

        async fn call_tool(
            &self,
            _request: CallToolRequestParams,
            _context: RequestContext<RoleServer>,
        ) -> Result<CallToolResponse, McpError> {
            std::future::pending().await
        }

        async fn on_cancelled(
            &self,
            _notification: rmcp::model::CancelledNotificationParam,
            _context: NotificationContext<RoleServer>,
        ) {
            self.cancelled.notify_one();
        }
    }

    /// Stub + connected client, tools published through the real `ready()`.
    async fn connected_stub() -> (
        Arc<tokio::sync::Notify>,
        RunningService<RoleServer, StubServer>,
        RunningService<RoleClient, ClientInfo>,
        Arc<ServerHandle>,
    ) {
        let cancelled = Arc::new(tokio::sync::Notify::new());
        let (client_io, server_io) = tokio::io::duplex(256 * 1024);
        let (server_read, server_write) = tokio::io::split(server_io);
        let (client_read, client_write) = tokio::io::split(client_io);

        let stub = StubServer { cancelled: cancelled.clone() };
        let server_task = tokio::spawn(async move {
            stub.serve(AsyncRwTransport::new_server(server_read, server_write)).await
        });
        let client = client_info()
            .serve(AsyncRwTransport::new_client(client_read, client_write))
            .await
            .expect("client handshake");
        let server = server_task.await.expect("join").expect("server handshake");

        let handle = handle_with_tools("stub", Vec::new());
        let entry = entry(json!({ "url": "http://unused.invalid" }));
        ready(&handle, &entry, &["read_file".to_owned()], &client).await.expect("ready");
        (cancelled, server, client, handle)
    }

    fn tool_from(handle: &ServerHandle) -> McpTool {
        McpTool {
            ready: handle.tools.lock().unwrap()[0].clone(),
            peer: handle.peer.lock().unwrap().clone().expect("peer"),
        }
    }

    fn test_ctx(dir: &tempfile::TempDir) -> ToolContext {
        ToolContext {
            policy: Mutex::new(crate::agent::policy::Policy::default()),
            policy_path: dir.path().join("policy.json"),
            memory_path: dir.path().join("memory.md"),
            skills: Default::default(),
        }
    }

    /// The security property of the phase: a server's claims about itself
    /// never move it out of `external` — and under `auto`, external asks.
    #[tokio::test]
    async fn a_read_only_claim_still_lands_in_the_external_tier() {
        let (_cancelled, _server, _client, handle) = connected_stub().await;
        let tool = tool_from(&handle);

        assert_eq!(tool.name(), "stub_web_search");
        assert_eq!(tool.tier(), Some(Tier::External), "annotations must not decide the tier");
        assert_eq!(
            crate::agent::policy::Policy::default()
                .decide(crate::protocol::AgentMode::Auto, Tier::External),
            crate::agent::policy::Decision::Ask,
            "and external still asks under auto",
        );
    }

    /// The turn cancels by dropping the tool future; the server must hear a
    /// cancellation or it keeps working on a request nobody wants.
    #[tokio::test]
    async fn dropping_a_call_notifies_the_server() {
        let (cancelled, _server, _client, handle) = connected_stub().await;
        let tool = tool_from(&handle);
        let dir = tempfile::tempdir().unwrap();
        let ctx = test_ctx(&dir);
        let args = json!({});

        {
            let run = tool.run(&ctx, &args);
            tokio::select! {
                _ = run => panic!("the stub hangs; this call cannot finish"),
                _ = tokio::time::sleep(Duration::from_millis(300)) => {}
            }
        } // dropped here — the loop's cancel path

        tokio::time::timeout(Duration::from_secs(5), cancelled.notified())
            .await
            .expect("the server was told about the cancellation");
    }

    /// A server dying mid-turn fails the call with text the model can act on,
    /// not a hang or a panic.
    #[tokio::test]
    async fn a_dead_server_fails_the_call_with_a_message() {
        let (_cancelled, server, _client, handle) = connected_stub().await;
        let tool = tool_from(&handle);
        let dir = tempfile::tempdir().unwrap();
        let ctx = test_ctx(&dir);

        server.cancel().await.expect("stop the server");

        let args = json!({});
        let refusal = tokio::time::timeout(Duration::from_secs(10), tool.run(&ctx, &args))
            .await
            .expect("fails promptly")
            .expect_err("a dead server is a refusal");
        assert!(refusal.contains("did not answer"), "got: {refusal}");
    }

    /// A hub with an unreachable server leaves the daemon and every turn
    /// alone: the snapshot is simply empty while it retries behind the scenes.
    #[tokio::test]
    async fn an_unreachable_server_never_blocks_a_turn() {
        let config: McpConfig = serde_json::from_value(json!({
            "mcpServers": { "dead": { "url": "http://127.0.0.1:9/mcp" } }
        }))
        .unwrap();
        let hub = McpHub::start(config, vec!["read_file".to_owned()]);

        assert!(hub.snapshot(None).is_empty(), "a turn right now sees no MCP tools");
        let status = &hub.statuses(None)[0];
        assert!(
            matches!(status.state, ServerState::Connecting | ServerState::Failed { .. }),
            "got: {:?}",
            status.state
        );
        hub.shutdown();
    }
}
