//! Tool resolve and call: the tools whose bodies run outside the harness
//! (an app's backend, an MCP server of an app or a connector), as an
//! app's manifest declares them or a catalogue entry names them, one call
//! of such a tool, and the readers apps' backends offer for the read
//! tool.

use async_trait::async_trait;
use contract::app::JsonSchemaObject;
use contract::harness::{CapabilityEntry, ToolDefinition};
use contract::principal::{CallContext, PrincipalRef};
use contract::session::{CallLabel, Content, Structured, Usage, ViewRef};
use serde_json::{Map, Value};
use tokio_util::sync::CancellationToken;

use crate::policy::CapabilityPin;

/// What answers a remote tool's calls.
#[derive(Debug, Clone, PartialEq)]
pub enum RemoteAddress {
    /// A tool an app's manifest declares, run in its backend.
    Backend { app: String, tool: String },
    /// A tool one of an app's MCP servers serves, by its served name.
    AppServer { app: String, tool: String },
    /// A connector's tool, by its served name.
    Connector { connector: String, tool: String },
}

/// One tool whose body runs outside the harness.
#[derive(Debug, Clone, PartialEq)]
pub struct RemoteTool {
    pub definition: ToolDefinition,
    pub title: String,
    pub label: CallLabel,
    pub mutating: bool,
    pub outbound: bool,
    /// The app or connector that declares it, and the name it shows under.
    pub source: String,
    pub source_name: String,
    pub capability: Option<CapabilityPin>,
    /// The providers a call runs through beyond the caller.
    pub chain: Vec<PrincipalRef>,
    /// The object schema its structured result is checked against.
    pub output: Option<JsonSchemaObject>,
    pub address: RemoteAddress,
}

/// One call of a remote tool.
pub struct RemoteCall<'a> {
    pub args: Map<String, Value>,
    pub context: &'a CallContext,
    pub signal: CancellationToken,
    /// The path of the opened file the calling view shows, which a call of
    /// an app's MCP server carries as `_meta['openai/resource'].path`.
    pub opened_path: Option<String>,
    /// Whether a person's act started the call's tree, with no agent on
    /// its way.
    pub pressed: bool,
}

/// What a remote body answered.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct RemoteAnswer {
    pub content: Vec<Content>,
    pub structured: Option<Structured>,
    /// Values for the view that renders the result; they never reach a
    /// model.
    pub meta: Option<Map<String, Value>>,
    pub view: Option<ViewRef>,
    /// Model tokens the body spent.
    pub usage: Option<Usage>,
}

#[derive(Debug, Clone, PartialEq)]
pub enum RemoteFailure {
    /// The body failed, with what the model reads of it.
    Failed(Vec<Content>),
    /// What ran the body ended before it answered: the outcome is unknown,
    /// in these words.
    Lost(String),
}

/// A form an MCP server asks the person to fill while a call runs.
#[derive(Debug, Clone, PartialEq)]
pub struct ElicitForm {
    pub message: String,
    /// The JSON Schema object of the form.
    pub schema: Map<String, Value>,
}

/// How the person answered a form, as MCP returns it.
#[derive(Debug, Clone, PartialEq)]
pub enum ElicitAnswer {
    Accept(Map<String, Value>),
    Decline,
    Cancel,
}

/// What a remote body reaches back into the harness through while it runs.
#[async_trait]
pub trait RemoteRun: Send + Sync {
    /// Keeps bytes the answer carries as an asset, and answers the part.
    async fn keep(&self, bytes: Vec<u8>, name: &str, media_type: &str) -> Result<Content, String>;
    /// A snapshot of the call's output so far.
    fn progress(&self, output: &str);
    /// Shows a form on an `elicitation` card and waits for the answer.
    async fn elicit(&self, form: ElicitForm) -> ElicitAnswer;
}

#[async_trait]
pub trait Tools: Send + Sync {
    /// Every tool an app's manifest declares, for its own agent.
    fn own(&self, app: &str) -> Vec<RemoteTool>;
    /// The tool a catalogue entry runs as, or the refusal in words.
    fn of(&self, entry: &CapabilityEntry) -> Result<RemoteTool, String>;
    /// The executor instance a call of a backend's tool binds to before it
    /// is dispatched, or the reason in words the backend cannot take it;
    /// none for a tool no backend runs.
    async fn executor(&self, tool: &RemoteTool) -> Result<Option<String>, String>;
    async fn call(
        &self,
        tool: &RemoteTool,
        call: RemoteCall<'_>,
        run: &dyn RemoteRun,
    ) -> Result<RemoteAnswer, RemoteFailure>;
    /// The app whose backend reads an extension for an app's reads, with
    /// the format it reads it as: the app's own claim, else one the person
    /// promoted; none when no reader serves it.
    fn reader_for(&self, app: &str, extension: &str) -> Option<(String, String)>;
    /// The text of a file through a reader, as a call with its own context;
    /// a failure is the reader's, in words.
    #[allow(clippy::too_many_arguments)]
    async fn read_with(
        &self,
        reader: &str,
        format: &str,
        extension: &str,
        name: &str,
        bytes: &[u8],
        context: &CallContext,
        signal: CancellationToken,
    ) -> Result<String, String>;
}
