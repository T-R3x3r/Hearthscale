//! What a view reaches through its source: the `ui://` document and the
//! resources of the MCP servers behind it, the app's own `mcp` servers when
//! an app of that id names them, else the connector of that id.

use apps::mcp::ServedView;
use serde_json::{Map, Value};

use crate::Mcp;

impl Mcp {
    /// Whether the app of this id names `mcp` servers, and its name.
    fn app_of(&self, source: &str) -> Option<String> {
        self.catalogue
            .manifest(source)
            .filter(|m| m.mcp.is_some())
            .map(|m| m.name)
    }

    /// A `ui://` view the source serves, titled with the name a person
    /// knows the source by; none when it serves none.
    pub(crate) async fn served_view(
        &self,
        source: &str,
        uri: &str,
    ) -> Result<Option<ServedView>, String> {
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

    /// Whether the app's own package serves the tool from a bundled MCP
    /// server, which runs inside the environment the person accepted.
    pub(crate) fn serves_bundled(&self, app: &str, tool: &str) -> bool {
        self.app_of(app).is_some() && self.servers.bundles(app, tool)
    }

    /// One `resources/read` of a view of the source, with `_meta` the view
    /// sent: a resource its servers serve.
    pub(crate) async fn read_resource(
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
}
