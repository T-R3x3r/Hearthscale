//! The shape every tool has: one definition the model sees, the two facts
//! the policy decides on, the path it would touch, and its body, which
//! runs in the harness for a core tool or outside it for an app's or a
//! connector's. Paths arrive as a root handle and a path inside it, and
//! are resolved against the session's roots at call time.

pub mod ask;
pub mod bash;
pub mod bridge;
pub mod edit;
pub mod find;
pub mod generate;
pub mod grep;
pub mod memory;
pub mod program;
pub mod read;
pub mod search;
pub mod workspace;
pub mod write;

use ports::async_trait;
use ports::contract::app::JsonSchemaObject;
use ports::contract::harness::ToolDefinition;
use ports::contract::principal::PrincipalRef;
use ports::contract::session::{CallLabel, Content, SessionRoot, Structured, ViewRef};
use ports::policy::{CapabilityPin, Target, ToolFacts};
use ports::tools::RemoteTool;
use serde_json::{Map, Value};
use toolkit::js;

use crate::dispatch::ToolRun;

pub type Args = Map<String, Value>;

/// What a body answers: content, the structured object, the values for
/// the view that never reach a model, and the provider's view that renders
/// it where the tool declares one.
#[derive(Debug, Clone, Default)]
pub struct Answer {
    pub content: Vec<Content>,
    pub structured: Option<Structured>,
    pub meta: Option<Map<String, Value>>,
    pub view: Option<ViewRef>,
}

impl Answer {
    pub fn text(words: impl Into<String>) -> Answer {
        Answer {
            content: text(words),
            ..Answer::default()
        }
    }
}

/// How a body failed.
#[derive(Debug, Clone)]
pub enum Failure {
    /// What the model reads of the failure.
    Content(Vec<Content>),
    /// What ran the body ended before it answered: the outcome is unknown,
    /// in these words.
    Lost(String),
}

impl From<String> for Failure {
    fn from(words: String) -> Failure {
        Failure::Content(text(words))
    }
}

impl From<&str> for Failure {
    fn from(words: &str) -> Failure {
        Failure::Content(text(words))
    }
}

pub type Outcome = Result<Answer, Failure>;

pub fn text(words: impl Into<String>) -> Vec<Content> {
    vec![Content::Text { text: words.into() }]
}

/// The body of a tool the harness runs itself.
#[async_trait]
pub trait Body: Send + Sync {
    /// The path a call would touch, a path outside every root, or the
    /// refusal in words; none for a tool that touches no path.
    fn target(&self, _args: &Args, _roots: &[SessionRoot]) -> Target {
        Target::None
    }
    async fn run(&self, args: &Args, run: &ToolRun) -> Outcome;
}

pub enum Executor {
    Core(Box<dyn Body>),
    Remote(Box<RemoteTool>),
}

/// A tool's input checked against its definition before the policy, and
/// its answer's structured object against `output` after the body.
pub struct Declared {
    pub output: Option<JsonSchemaObject>,
}

pub struct Tool {
    pub definition: ToolDefinition,
    /// The words a card names the tool by: its manifest title, or the
    /// core's own words for a core tool.
    pub title: String,
    pub mutating: bool,
    pub outbound: bool,
    /// For a tool a manifest or a connector declares, and a core tool that
    /// leaves its input to the schema.
    pub declared: Option<Declared>,
    /// Where a tool of another app or a connector comes from, and the name
    /// the card shows.
    pub source: Option<String>,
    pub source_name: Option<String>,
    /// How the transcript shows a call, for a tool an app or a connector
    /// declares.
    pub label: Option<CallLabel>,
    pub capability: Option<CapabilityPin>,
    /// The providers a call runs through beyond the caller.
    pub chain: Vec<PrincipalRef>,
    /// The description a small model reads in place of the definition's.
    pub brief: Option<String>,
    pub executor: Executor,
}

impl Tool {
    /// A core tool: run by the harness, from the core's own words.
    pub fn core(
        definition: ToolDefinition,
        title: &str,
        mutating: bool,
        outbound: bool,
        body: impl Body + 'static,
    ) -> Tool {
        Tool {
            definition,
            title: title.into(),
            mutating,
            outbound,
            declared: None,
            source: None,
            source_name: None,
            label: None,
            capability: None,
            chain: Vec::new(),
            brief: None,
            executor: Executor::Core(Box::new(body)),
        }
    }

    /// The same core tool, its input checked against its definition.
    pub fn declared(mut self, output: Option<JsonSchemaObject>) -> Tool {
        self.declared = Some(Declared { output });
        self
    }

    /// A tool whose body runs outside the harness.
    pub fn remote(remote: RemoteTool) -> Tool {
        Tool {
            definition: remote.definition.clone(),
            title: remote.title.clone(),
            mutating: remote.mutating,
            outbound: remote.outbound,
            declared: Some(Declared {
                output: remote.output.clone(),
            }),
            source: Some(remote.source.clone()),
            source_name: Some(remote.source_name.clone()),
            label: Some(remote.label.clone()),
            capability: remote.capability.clone(),
            chain: remote.chain.clone(),
            brief: None,
            executor: Executor::Remote(Box::new(remote)),
        }
    }

    /// The same tool, described to a small model in these words.
    pub fn brief(mut self, words: impl Into<String>) -> Tool {
        self.brief = Some(words.into());
        self
    }

    pub fn name(&self) -> &str {
        &self.definition.name
    }

    /// The definition the request lists: for a small model, with the
    /// brief description where the tool has one.
    pub fn listed(&self, small: bool) -> ToolDefinition {
        match &self.brief {
            Some(brief) if small => ToolDefinition {
                description: brief.clone(),
                ..self.definition.clone()
            },
            _ => self.definition.clone(),
        }
    }

    /// The path a call would touch; arguments a core tool cannot read name
    /// their refusal.
    pub fn target(&self, args: &Args, roots: &[SessionRoot]) -> Target {
        match &self.executor {
            Executor::Core(body) => body.target(args, roots),
            Executor::Remote(_) => Target::None,
        }
    }

    pub fn facts(&self) -> ToolFacts {
        ToolFacts {
            name: self.definition.name.clone(),
            title: self.title.clone(),
            mutating: self.mutating,
            outbound: self.outbound,
            source: self.source.clone(),
            source_name: self.source_name.clone(),
            capability: self.capability.clone(),
        }
    }
}

/// The core tool set, in a fixed order, filtered to the names an agent
/// lists in `agent.tools`; `generate` describes the cards a job of the
/// app can run on.
pub fn core_tools(
    names: &[String],
    agents: &indexmap::IndexMap<String, ports::contract::app::AgentDefinition>,
    jobs: &[ports::models::JobCard],
) -> Vec<Tool> {
    let mut all = vec![
        read::read_tool(),
        write::write_tool(),
        edit::edit_tool(),
        find::find_tool(),
        grep::grep_tool(),
        search::search_tool(),
    ];
    all.extend(bash::bash_tools());
    all.push(generate::generate_tool(jobs));
    all.extend(crate::helpers::helper_tools(agents));
    all.push(ask::ask_tool());
    all.extend(bridge::bridge_tools());
    all.push(workspace::workspace_open_tool());
    all.into_iter()
        .filter(|tool| names.iter().any(|n| n == tool.name()))
        .collect()
}

/// A definition from its parts and a JSON Schema written as JSON.
pub fn definition(name: &str, description: &str, parameters: Value) -> ToolDefinition {
    let Value::Object(parameters) = parameters else {
        unreachable!("a tool's parameters are an object schema");
    };
    ToolDefinition {
        name: name.into(),
        description: description.into(),
        parameters,
    }
}

/// The bytes a text answer may carry: the call's room in the window, at
/// the four characters to a token of prose; the turn cuts a denser text
/// to the room by its tokens.
pub fn output_cap(room: u64) -> usize {
    room as usize * 4
}

/// The page of a file as a person calls it: a label of one word is the
/// number the document prints on the page; a longer one names the page
/// itself.
pub fn page_words(page: Option<u32>, label: Option<&str>) -> Option<String> {
    match (label, page) {
        (Some(label), _) if label.contains(' ') => Some(label.to_string()),
        (Some(label), _) => Some(format!("page {label}")),
        (None, Some(page)) => Some(format!("page {page}")),
        (None, None) => None,
    }
}

/// The link to a file, at a page where one is named, by the file's name
/// and the page as a person calls it; the client shows each such link of
/// a turn's results among the answer's sources. None for a path that is
/// not an absolute file path.
pub fn file_link(path: &str, page: Option<u32>, label: Option<&str>) -> Option<Content> {
    let mut url = url::Url::from_file_path(path).ok()?;
    if let Some(page) = page {
        url.set_fragment(Some(&format!("page={page}")));
    }
    let name = std::path::Path::new(path)
        .file_name()?
        .to_string_lossy()
        .into_owned();
    Some(Content::ResourceLink {
        uri: url.to_string(),
        name: Some(match page_words(page, label) {
            Some(page) => format!("{name}, {page}"),
            None => name,
        }),
    })
}

/// A string argument, or the refusal.
pub fn string_arg(args: &Args, name: &str, required: bool) -> Result<String, String> {
    match args.get(name) {
        None | Some(Value::Null) if required => Err(format!("\"{name}\" is required")),
        None | Some(Value::Null) => Ok(String::new()),
        Some(Value::String(s)) => Ok(s.clone()),
        Some(_) => Err(format!("\"{name}\" must be a string")),
    }
}

/// A number argument, or none; a string that reads as a number is taken
/// as one, because small models quote numbers.
pub fn number_arg(args: &Args, name: &str) -> Result<Option<f64>, String> {
    let parsed = match args.get(name) {
        None | Some(Value::Null) => return Ok(None),
        Some(Value::String(s)) if s.is_empty() => return Ok(None),
        Some(Value::Number(n)) => n.as_f64().unwrap_or(f64::NAN),
        Some(Value::String(s)) => js::number(s),
        Some(Value::Bool(b)) => f64::from(u8::from(*b)),
        Some(_) => f64::NAN,
    };
    if parsed.is_finite() {
        Ok(Some(parsed))
    } else {
        Err(format!("\"{name}\" must be a number"))
    }
}

/// A number as JavaScript writes it.
pub fn number_text(n: f64) -> String {
    serde_json::Number::from_f64(n).map_or_else(|| n.to_string(), |n| js::number_words(&n))
}

/// `String(value)` for an argument, `undefined` for one that is absent.
pub fn js_string(value: Option<&Value>) -> String {
    value.map_or_else(|| "undefined".into(), js::string_of)
}
