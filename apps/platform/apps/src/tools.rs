//! An app's declared tools as the agent harness calls them: the manifest's
//! declaration is the definition, the consented flags and the schemas, and
//! the address of the backend that runs the body.

use contract::app::ToolDeclaration;
use contract::authority::Right;
use contract::harness::{CapabilityEntry, ToolDefinition};
use contract::principal::PrincipalRef;
use contract::session::{CallLabel, CallSource, SourceKind};
use ports::policy::CapabilityPin;
use ports::tools::{RemoteAddress, RemoteTool};

use crate::catalogue::Catalogue;

/// A declared tool of an app as its own agent calls it, on the app's
/// backend.
fn backend_tool(app: &str, app_name: &str, declared: &ToolDeclaration) -> RemoteTool {
    RemoteTool {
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
                name: app_name.to_string(),
            },
        },
        mutating: declared.mutating,
        outbound: declared.outbound,
        source: app.to_string(),
        source_name: app_name.to_string(),
        capability: None,
        chain: Vec::new(),
        output: declared.output.clone(),
        address: RemoteAddress::Backend {
            app: app.to_string(),
            tool: declared.name.clone(),
        },
    }
}

impl Catalogue {
    /// Every tool an app's manifest declares, for its own agent.
    pub fn own_tools(&self, app: &str) -> Vec<RemoteTool> {
        let Some(record) = self.record(app) else {
            return Vec::new();
        };
        let manifest = record.manifest;
        manifest
            .tools
            .iter()
            .flatten()
            .map(|declared| backend_tool(app, &manifest.name, declared))
            .collect()
    }

    /// The tool a catalogue entry runs as, or the refusal in words: the
    /// declared tool under the entry's name and pin, called with the app
    /// in the chain.
    pub fn tool_of(&self, entry: &CapabilityEntry) -> Result<RemoteTool, String> {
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
        let mut tool = backend_tool(&entry.source, &manifest.name, declared);
        tool.definition.name = entry.name.clone();
        tool.definition.description = entry.description.clone();
        tool.title = entry.title.clone();
        tool.source_name = entry.source_name.clone();
        tool.capability = entry.pin.as_ref().map(|pin| CapabilityPin {
            right: Right::Capability,
            subject: entry.id.clone(),
            pin: pin.clone(),
        });
        tool.chain = vec![PrincipalRef::App {
            id: entry.source.clone(),
        }];
        Ok(tool)
    }
}
