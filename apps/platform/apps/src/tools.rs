//! An app's declared tools as the agent harness calls them: the manifest's
//! declaration is the definition, the consented flags and the schemas, and
//! the body runs in the app's backend.

use contract::authority::Right;
use contract::harness::{CapabilityEntry, ToolDefinition};
use contract::principal::PrincipalRef;
use contract::session::{CallLabel, CallSource, SourceKind};
use ports::async_trait;
use ports::policy::CapabilityPin;
use ports::tools::{
    RemoteAddress, RemoteAnswer, RemoteCall, RemoteFailure, RemoteRun, RemoteTool, Tools,
};

use crate::catalogue::Catalogue;

/// What every call of a backend's tool meets in this platform, which runs
/// no app backend.
fn no_backend(name: &str) -> String {
    format!("{name}'s backend cannot start: this platform runs no app backends")
}

#[async_trait]
impl Tools for Catalogue {
    fn own(&self, app: &str) -> Vec<RemoteTool> {
        let Some(record) = self.record(app) else {
            return Vec::new();
        };
        let manifest = record.manifest;
        manifest
            .tools
            .iter()
            .flatten()
            .map(|declared| RemoteTool {
                definition: ToolDefinition {
                    name: declared.name.clone(),
                    description: declared.description.clone(),
                    parameters: declared.input.clone(),
                },
                title: declared.title.clone(),
                label: CallLabel {
                    title: declared.title.clone(),
                    icon: declared.icon,
                    source: CallSource {
                        kind: SourceKind::App,
                        id: app.to_string(),
                        name: manifest.name.clone(),
                    },
                },
                mutating: declared.mutating,
                outbound: declared.outbound,
                source: app.to_string(),
                source_name: manifest.name.clone(),
                capability: None,
                chain: Vec::new(),
                output: declared.output.clone(),
                address: RemoteAddress::Backend {
                    app: app.to_string(),
                    tool: declared.name.clone(),
                },
            })
            .collect()
    }

    fn of(&self, entry: &CapabilityEntry) -> Result<RemoteTool, String> {
        let record = self.record(&entry.source).ok_or_else(|| {
            format!(
                "refused: {} no longer declares {}",
                entry.source_name, entry.name
            )
        })?;
        let manifest = record.manifest;
        let declared = manifest
            .tools
            .iter()
            .flatten()
            .find(|t| format!("{}_{}", entry.source, t.name) == entry.name)
            .ok_or_else(|| {
                format!(
                    "refused: {} no longer declares {}",
                    entry.source_name, entry.name
                )
            })?;
        Ok(RemoteTool {
            definition: ToolDefinition {
                name: entry.name.clone(),
                description: entry.description.clone(),
                parameters: declared.input.clone(),
            },
            title: entry.title.clone(),
            label: CallLabel {
                title: declared.title.clone(),
                icon: declared.icon,
                source: CallSource {
                    kind: SourceKind::App,
                    id: entry.source.clone(),
                    name: manifest.name.clone(),
                },
            },
            mutating: declared.mutating,
            outbound: declared.outbound,
            source: entry.source.clone(),
            source_name: entry.source_name.clone(),
            capability: entry.pin.as_ref().map(|pin| CapabilityPin {
                right: Right::Capability,
                subject: entry.id.clone(),
                pin: pin.clone(),
            }),
            chain: vec![PrincipalRef::App {
                id: entry.source.clone(),
            }],
            output: declared.output.clone(),
            address: RemoteAddress::Backend {
                app: entry.source.clone(),
                tool: declared.name.clone(),
            },
        })
    }

    async fn executor(&self, tool: &RemoteTool) -> Result<Option<String>, String> {
        Err(no_backend(&tool.source_name))
    }

    async fn call(
        &self,
        tool: &RemoteTool,
        _call: RemoteCall<'_>,
        _run: &dyn RemoteRun,
    ) -> Result<RemoteAnswer, RemoteFailure> {
        Err(RemoteFailure::Failed(vec![
            contract::session::Content::Text {
                text: no_backend(&tool.source_name),
            },
        ]))
    }
}
