//! The tool port as the harness reaches every remote body: a tool of an
//! app's backend goes to the backends, a tool a connector or an app's own
//! MCP server serves goes to its server. The answer's view is the `ui://`
//! view the tool names, of the app or connector that serves it.

use std::sync::Arc;

use contract::harness::CapabilityEntry;
use contract::principal::CallContext;
use contract::session::{Content, Structured, ViewRef};
use ports::async_trait;
use ports::tools::{
    RemoteAddress, RemoteAnswer, RemoteCall, RemoteFailure, RemoteRun, RemoteTool, Tools,
};
use serde_json::{Map, json};
use tokio_util::sync::CancellationToken;

use crate::Mcp;

pub struct PlatformTools {
    /// The port of the apps' backends.
    pub backends: Arc<dyn Tools>,
    pub mcp: Arc<Mcp>,
}

fn failed(words: String) -> RemoteFailure {
    RemoteFailure::Failed(vec![Content::Text { text: words }])
}

#[async_trait]
impl Tools for PlatformTools {
    fn own(&self, app: &str) -> Vec<RemoteTool> {
        self.backends.own(app)
    }

    fn of(&self, entry: &CapabilityEntry) -> Result<RemoteTool, String> {
        self.backends.of(entry)
    }

    async fn executor(&self, tool: &RemoteTool) -> Result<Option<String>, String> {
        match &tool.address {
            RemoteAddress::Backend { .. } => self.backends.executor(tool).await,
            RemoteAddress::AppServer { .. } | RemoteAddress::Connector { .. } => Ok(None),
        }
    }

    async fn call(
        &self,
        tool: &RemoteTool,
        call: RemoteCall<'_>,
        run: &dyn RemoteRun,
    ) -> Result<RemoteAnswer, RemoteFailure> {
        let answered = match &tool.address {
            RemoteAddress::Backend { .. } => return self.backends.call(tool, call, run).await,
            RemoteAddress::Connector { connector, tool } => {
                self.mcp
                    .connectors
                    .call(connector, tool, call.args, None, &call.signal, run)
                    .await
            }
            RemoteAddress::AppServer { app, tool } => {
                let meta = call.opened_path.as_ref().map(|path| {
                    Map::from_iter([("openai/resource".to_string(), json!({ "path": path }))])
                });
                self.mcp
                    .servers
                    .call(app, tool, call.args, meta, &call.signal, run)
                    .await
            }
        };
        let result = answered.map_err(failed)?;
        if result.is_error {
            return Err(RemoteFailure::Failed(result.content));
        }
        Ok(RemoteAnswer {
            content: result.content,
            structured: result.structured.map(Structured),
            meta: result.meta,
            view: result.view.map(|id| ViewRef {
                app: tool.source.clone(),
                id,
            }),
            usage: None,
        })
    }

    fn reader_for(&self, app: &str, extension: &str) -> Option<(String, String)> {
        self.backends.reader_for(app, extension)
    }

    async fn read_with(
        &self,
        reader: &str,
        format: &str,
        extension: &str,
        name: &str,
        bytes: &[u8],
        context: &CallContext,
        signal: CancellationToken,
    ) -> Result<String, String> {
        self.backends
            .read_with(reader, format, extension, name, bytes, context, signal)
            .await
    }
}
