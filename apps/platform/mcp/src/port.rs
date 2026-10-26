//! What the apps module reaches of the MCP side, `apps::mcp::Mcp`: the
//! catalogue entries of MCP tools, a connector's tools as one app sees
//! them and the tools an app's own servers serve beside the ones its
//! manifest declares, the tool an entry of either runs as, the lifecycle of
//! an app's servers and connectors, the connector packages the market
//! installs, and what a view reaches through its source: the `ui://`
//! document and the resources of the MCP servers behind it, the app's own
//! `mcp` servers when an app of that id names them, else the connector of
//! that id.

use std::path::PathBuf;

use apps::mcp::ServedView;
use contract::app::{Manifest, ToolVisibility};
use contract::authority::Right;
use contract::harness::{CapabilityEntry, CapabilityKind, CapabilityState, ToolDefinition};
use contract::principal::PrincipalRef;
use contract::session::{CallLabel, CallSource, SourceKind};
use ports::async_trait;
use ports::policy::CapabilityPin;
use ports::tools::{RemoteAddress, RemoteTool};
use serde_json::{Map, Value};

use crate::Mcp;
use crate::connectors::{connector_config, tool_pin};
use crate::names::model_names;
use crate::server::{LiveTool, state_words};

/// The visibility an entry carries: none when both may call the tool.
fn visibility_of(tool: &LiveTool) -> Option<Vec<ToolVisibility>> {
    let both = tool.visibility.contains(&ToolVisibility::Model)
        && tool.visibility.contains(&ToolVisibility::App);
    (!both).then(|| tool.visibility.clone())
}

impl Mcp {
    /// Whether the app of this id names `mcp` servers, and its name.
    fn app_of(&self, source: &str) -> Option<String> {
        self.catalogue
            .manifest(source)
            .filter(|m| m.mcp.is_some())
            .map(|m| m.name)
    }
}

#[async_trait]
impl apps::mcp::Mcp for Mcp {
    fn connector_entries(&self, caller: &str) -> Vec<CapabilityEntry> {
        self.connectors
            .tools(caller)
            .into_iter()
            .map(|t| CapabilityEntry {
                id: format!("connector:{}/{}", t.connector, t.tool.name),
                kind: CapabilityKind::Tool,
                title: t.tool.name.clone(),
                icon: None,
                description: t.tool.description.clone(),
                parameters: Some(t.tool.input_schema.clone()),
                output: t.tool.output_schema.clone(),
                pin: Some(tool_pin(&t.tool)),
                mutating: t.mutating,
                outbound: true,
                state: if t.pending {
                    CapabilityState::Pending
                } else if t.available {
                    CapabilityState::Available
                } else {
                    CapabilityState::Unavailable
                },
                reason: t.reason,
                attached: self.connectors.attached(caller, &t.connector),
                visibility: visibility_of(&t.tool),
                source: t.connector,
                source_name: t.connector_name,
                name: t.name,
            })
            .collect()
    }

    fn server_entries(&self, app: &str) -> Vec<CapabilityEntry> {
        let Some(manifest) = self.catalogue.manifest(app) else {
            return Vec::new();
        };
        let declared: Vec<String> = manifest
            .tools
            .iter()
            .flatten()
            .map(|t| t.name.clone())
            .collect();
        let served: Vec<_> = self
            .servers
            .tools(app)
            .into_iter()
            .filter(|(tool, _, _)| !declared.contains(&tool.name))
            .collect();
        let names = model_names(
            app,
            &served
                .iter()
                .map(|(t, _, _)| t.name.as_str())
                .collect::<Vec<_>>(),
        );
        let pending = self.servers.pending(app);
        served
            .into_iter()
            .map(|(tool, server, _)| {
                let state = server.state();
                let up = state == contract::connectors::ConnectorState::Connected
                    && tool.problem.is_none();
                let waits = pending.contains(&tool.name);
                CapabilityEntry {
                    id: format!("app:{app}/{}", tool.name),
                    name: names[&tool.name].clone(),
                    kind: CapabilityKind::Tool,
                    source: app.to_string(),
                    source_name: manifest.name.clone(),
                    title: tool.title.clone(),
                    icon: None,
                    description: tool.description.clone(),
                    parameters: Some(tool.input_schema.clone()),
                    output: tool.output_schema.clone(),
                    pin: Some(tool_pin(&tool)),
                    mutating: !tool.read_only,
                    outbound: tool.open_world,
                    state: if !up {
                        CapabilityState::Unavailable
                    } else if waits {
                        CapabilityState::Pending
                    } else {
                        CapabilityState::Available
                    },
                    reason: (!up).then(|| {
                        tool.problem
                            .clone()
                            .unwrap_or_else(|| format!("its MCP server {}", state_words(state)))
                    }),
                    attached: true,
                    visibility: visibility_of(&tool),
                }
            })
            .collect()
    }

    fn tool_of(&self, entry: &CapabilityEntry) -> Result<RemoteTool, String> {
        let connector = entry.id.starts_with("connector:");
        // The name the source serves the tool by.
        let served = entry.id[entry.id.find('/').map_or(0, |i| i + 1)..].to_string();
        let address = if connector {
            RemoteAddress::Connector {
                connector: entry.source.clone(),
                tool: served,
            }
        } else if self
            .servers
            .tools(&entry.source)
            .iter()
            .any(|(tool, _, _)| tool.name == served)
        {
            RemoteAddress::AppServer {
                app: entry.source.clone(),
                tool: served,
            }
        } else {
            return Err(format!(
                "refused: {} no longer declares {}",
                entry.source_name, entry.name
            ));
        };
        Ok(RemoteTool {
            definition: ToolDefinition {
                name: entry.name.clone(),
                description: entry.description.clone(),
                parameters: entry.parameters.clone().unwrap_or_else(|| {
                    Map::from_iter([
                        ("type".to_string(), Value::String("object".into())),
                        ("properties".to_string(), Value::Object(Map::new())),
                    ])
                }),
            },
            title: entry.title.clone(),
            label: CallLabel {
                title: entry.title.clone(),
                icon: None,
                source: CallSource {
                    kind: if connector {
                        SourceKind::Connector
                    } else {
                        SourceKind::App
                    },
                    id: entry.source.clone(),
                    name: entry.source_name.clone(),
                },
            },
            mutating: entry.mutating,
            outbound: entry.outbound,
            source: entry.source.clone(),
            source_name: entry.source_name.clone(),
            capability: entry.pin.as_ref().map(|pin| CapabilityPin {
                right: if connector {
                    Right::Connector
                } else {
                    Right::Capability
                },
                subject: entry.id.clone(),
                pin: pin.clone(),
            }),
            chain: if connector {
                Vec::new()
            } else {
                vec![PrincipalRef::App {
                    id: entry.source.clone(),
                }]
            },
            output: entry.output.clone(),
            address,
        })
    }

    async fn app_removed(&self, app: &str) {
        // The connectors it was given are access, which goes with it.
        for info in self.connectors.list() {
            if self.connectors.attached(app, &info.config.id) {
                self.connectors
                    .set_attached(app, &info.config.id, false, PrincipalRef::Core);
            }
        }
        self.servers.stop(app).await;
        self.servers.forget(app);
    }

    async fn app_stopped(&self, app: &str) {
        self.servers.stop(app).await;
    }

    fn has_connector(&self, id: &str) -> bool {
        self.connectors.has(id)
    }

    fn connector_loaded(&self, app: &str, connector: &str) -> bool {
        self.connectors.loaded(app, connector)
    }

    fn connector_enabled(&self, id: &str) -> Option<bool> {
        self.connectors.config_of(id).map(|c| c.enabled)
    }

    fn connector_version(&self, id: &str) -> Option<String> {
        self.connectors.version_of(id)
    }

    fn connector_folder(&self, id: &str) -> PathBuf {
        self.connectors.folder_of(id)
    }

    async fn disconnect(&self, id: &str) {
        self.connectors.disconnect(id).await;
    }

    async fn reconnect(&self, id: &str) {
        self.connectors.reconnect(id).await;
    }

    async fn upsert_package(
        &self,
        manifest: &Manifest,
        enabled: bool,
        by: PrincipalRef,
    ) -> Result<(), String> {
        let mut config = connector_config(manifest)?;
        config.enabled = enabled;
        self.connectors.upsert(config, by, &[]).await
    }

    async fn attach(&self, app: &str, connector: &str, by: PrincipalRef) -> Result<(), String> {
        if self.connectors.set_attached(app, connector, true, by) {
            Ok(())
        } else {
            Err(format!("no connector {connector}"))
        }
    }

    async fn forget_logins(&self, app: &str) -> Option<String> {
        self.logins.forget_all(app).await
    }

    async fn view(&self, source: &str, uri: &str) -> Result<Option<ServedView>, String> {
        let app = self.app_of(source);
        let view = match &app {
            Some(_) => self.servers.view(source, uri).await?,
            None => self.connectors.view(source, uri).await?,
        };
        let title = app.or_else(|| self.connectors.config_of(source).map(|c| c.name));
        Ok(view.zip(title).map(|(view, title)| ServedView {
            title,
            html: view.html,
            connect_domains: view.csp.connect_domains,
            resource_domains: view.csp.resource_domains,
            frame_domains: view.csp.frame_domains,
            prefers_border: view.prefers_border,
            modes: view.modes,
        }))
    }

    async fn read(
        &self,
        source: &str,
        uri: &str,
        meta: Option<Map<String, Value>>,
    ) -> Result<Value, String> {
        match self.app_of(source) {
            Some(_) => self.servers.read(source, uri, meta).await,
            None => self.connectors.read(source, uri, meta).await,
        }
    }

    fn bundles(&self, app: &str, tool: &str) -> bool {
        self.app_of(app).is_some() && self.servers.bundles(app, tool)
    }
}
