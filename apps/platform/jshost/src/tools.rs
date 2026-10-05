//! The tool port as the harness reaches the apps: the catalogue declares
//! each tool, and its body runs in the app's backend, bound to the
//! isolate that took the call.

use std::sync::Arc;

use apps::catalogue::Catalogue;
use contract::harness::CapabilityEntry;
use contract::session::{Content, ViewRef};
use ports::async_trait;
use ports::tools::{
    RemoteAddress, RemoteAnswer, RemoteCall, RemoteFailure, RemoteRun, RemoteTool, Tools,
};
use serde_json::{Map, Value};
use tokio::sync::mpsc;

use crate::hosts::{BackendCall, Failure, Flags, Hosts};

const LOST: &str = "Interrupted; outcome unknown: the app host ended before it answered.";
const LOST_EXECUTOR: &str =
    "Interrupted; outcome unknown: the window running this call closed before it answered.";

pub struct AppTools {
    pub catalogue: Arc<Catalogue>,
    pub hosts: Arc<Hosts>,
}

fn failed(words: impl Into<String>) -> RemoteFailure {
    RemoteFailure::Failed(vec![Content::Text { text: words.into() }])
}

/// What in a backend's answer falls outside the closed content union, or
/// none when it all fits.
fn misfit(answer: &Value) -> Option<String> {
    let parts = answer.get("content").and_then(Value::as_array);
    for (i, part) in parts.into_iter().flatten().enumerate() {
        let text = |key: &str| part.get(key).is_some_and(Value::is_string);
        let fits = match part.get("kind").and_then(Value::as_str) {
            Some("text") => text("text"),
            Some("asset") => text("asset") && text("mediaType"),
            Some("resource_link") => text("uri"),
            _ => false,
        };
        if !fits {
            return Some(format!(
                "content part {i}, which is not text, an asset or a resource link"
            ));
        }
    }
    match answer.get("structured") {
        None | Some(Value::Object(_)) => None,
        Some(_) => Some("a structured result that is not one object".into()),
    }
}

/// The view that renders one answer of a tool: the one the tool declares,
/// which the answer may name again. An answer that names another view
/// shows none, so a card never shows less than the result renders through.
fn answer_view(named: Option<&str>, declared: Option<&str>, app: &str) -> Option<ViewRef> {
    let declared = declared?;
    if named.is_some_and(|n| n != declared) {
        return None;
    }
    Some(ViewRef {
        app: app.to_string(),
        id: declared.to_string(),
    })
}

#[async_trait]
impl Tools for AppTools {
    fn own(&self, app: &str) -> Vec<RemoteTool> {
        self.catalogue.own_tools(app)
    }

    fn of(&self, entry: &CapabilityEntry) -> Result<RemoteTool, String> {
        self.catalogue.tool_of(entry)
    }

    async fn executor(&self, tool: &RemoteTool) -> Result<Option<String>, String> {
        match &tool.address {
            RemoteAddress::Backend { app, .. } => self.hosts.instance_of(app).await.map(Some),
            RemoteAddress::AppServer { .. } | RemoteAddress::Connector { .. } => Err(format!(
                "{} serves its tools over MCP, which this platform does not reach",
                tool.source_name
            )),
        }
    }

    async fn call(
        &self,
        tool: &RemoteTool,
        call: RemoteCall<'_>,
        run: &dyn RemoteRun,
    ) -> Result<RemoteAnswer, RemoteFailure> {
        let RemoteAddress::Backend { app, tool: name } = &tool.address else {
            return Err(failed(format!(
                "{} serves its tools over MCP, which this platform does not reach",
                tool.source_name
            )));
        };
        let declared = self
            .catalogue
            .manifest(app)
            .and_then(|m| m.tools)
            .and_then(|tools| tools.into_iter().find(|t| &t.name == name))
            .ok_or_else(|| {
                failed(format!(
                    "refused: {} no longer declares {name}",
                    tool.source_name
                ))
            })?;
        let (progress, mut outputs) = mpsc::unbounded_channel::<String>();
        let execute = self.hosts.execute(BackendCall {
            app: app.clone(),
            tool: name.clone(),
            timeout_ms: declared.timeout_ms,
            flags: Flags {
                mutating: declared.mutating,
                outbound: declared.outbound,
            },
            input: Value::Object(call.args),
            context: call.context.clone(),
            signal: call.signal,
            progress,
        });
        tokio::pin!(execute);
        let answer = loop {
            tokio::select! {
                answer = &mut execute => break answer,
                Some(output) = outputs.recv() => run.progress(&output),
            }
        };
        let (answer, usage) = match answer {
            Ok(answered) => answered,
            Err(Failure::Lost) => return Err(RemoteFailure::Lost(LOST.into())),
            Err(Failure::LostExecutor) => return Err(RemoteFailure::Lost(LOST_EXECUTOR.into())),
            Err(Failure::Refused(words)) => return Err(failed(words)),
        };
        if let Some(problem) = misfit(&answer) {
            return Err(failed(format!("refused: {app} answered {problem}")));
        }
        let content: Vec<Content> = answer
            .get("content")
            .cloned()
            .map(serde_json::from_value)
            .transpose()
            .map_err(|e| {
                failed(format!(
                    "refused: {app} answered content that does not read: {e}"
                ))
            })?
            .unwrap_or_default();
        let object = |key: &str| -> Option<Map<String, Value>> {
            answer.get(key).and_then(Value::as_object).cloned()
        };
        Ok(RemoteAnswer {
            content,
            structured: object("structured"),
            meta: None,
            view: answer_view(
                answer.get("view").and_then(Value::as_str),
                declared.view.as_deref(),
                app,
            ),
            usage,
        })
    }
}
