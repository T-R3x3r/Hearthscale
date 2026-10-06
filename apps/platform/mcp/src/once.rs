//! One MCP server read once, outside any connection the platform holds:
//! the handshake, its capabilities, every page of its tools and its
//! resources, and the reads of the resources a caller names, each as the
//! server answers it in JSON. `hearthscale import` reads a plugin's servers
//! so.

use rmcp::model::{
    ClientCapabilities, ClientConfig, ClientRequest, Implementation, ListResourcesRequest,
    ListToolsRequest, PaginatedRequestParams, ProtocolVersion, ReadResourceRequest,
    ReadResourceRequestParams, ServerResult,
};
use rmcp::service::RunningService;
use rmcp::{ClientHandler, RoleClient, ServiceExt};
use serde_json::Value;

use crate::server::{CONNECT_TIMEOUT, request_words};
use crate::transport::Opened;

/// The client a one-time reader introduces itself as.
#[derive(Clone)]
struct Reader {
    name: String,
    version: String,
}

impl ClientHandler for Reader {
    fn get_info(&self) -> ClientConfig {
        ClientConfig::new(
            ClientCapabilities::default(),
            Implementation::new(self.name.clone(), self.version.clone()),
        )
        .with_protocol_version(ProtocolVersion::LATEST_WITH_INITIALIZE)
    }
}

/// A server connected once.
pub struct OneTime {
    client: RunningService<RoleClient, Reader>,
}

/// Every page of one listing, the items under `field`.
async fn pages(
    client: &RunningService<RoleClient, Reader>,
    field: &str,
    request: impl Fn(PaginatedRequestParams) -> ClientRequest,
) -> Result<Vec<Value>, String> {
    let mut items = Vec::new();
    let mut cursor: Option<String> = None;
    loop {
        let mut params = PaginatedRequestParams::default();
        params.cursor = cursor.clone();
        let answer = client
            .send_request(request(params))
            .await
            .map_err(|e| request_words(&e))?;
        let page = match answer {
            ServerResult::ListToolsResult(page) => serde_json::to_value(&page),
            ServerResult::ListResourcesResult(page) => serde_json::to_value(&page),
            _ => {
                return Err(format!(
                    "the server answered its {field} with something else"
                ));
            }
        }
        .unwrap_or(Value::Null);
        items.extend(
            page.get(field)
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .cloned(),
        );
        cursor = page
            .get("nextCursor")
            .and_then(Value::as_str)
            .map(str::to_string);
        if cursor.is_none() {
            return Ok(items);
        }
    }
}

impl OneTime {
    /// Connects over an opened transport as the named client.
    pub async fn connect(opened: Opened, name: &str, version: &str) -> Result<OneTime, String> {
        let reader = Reader {
            name: name.to_string(),
            version: version.to_string(),
        };
        let client = tokio::time::timeout(CONNECT_TIMEOUT, async {
            match opened {
                Opened::Isolate(transport) => reader.serve(transport).await,
                Opened::Http(transport) => reader.serve(*transport).await,
            }
        })
        .await
        .map_err(|_| {
            format!(
                "MCP error -32001: Request timed out after {} ms",
                CONNECT_TIMEOUT.as_millis()
            )
        })?
        .map_err(|e| e.to_string())?;
        Ok(OneTime { client })
    }

    /// The capabilities the server declared in its handshake.
    pub fn capabilities(&self) -> Value {
        self.client
            .peer_info()
            .and_then(|info| serde_json::to_value(&info.capabilities).ok())
            .unwrap_or_else(|| Value::Object(Default::default()))
    }

    /// Every tool the server lists.
    pub async fn tools(&self) -> Result<Vec<Value>, String> {
        pages(&self.client, "tools", |params| {
            ClientRequest::ListToolsRequest(ListToolsRequest::with_param(params))
        })
        .await
    }

    /// Every resource the server lists.
    pub async fn resources(&self) -> Result<Vec<Value>, String> {
        pages(&self.client, "resources", |params| {
            ClientRequest::ListResourcesRequest(ListResourcesRequest::with_param(params))
        })
        .await
    }

    /// One `resources/read`, as the server answers it.
    pub async fn read(&self, uri: &str) -> Result<Value, String> {
        let answer = self
            .client
            .send_request(ClientRequest::ReadResourceRequest(
                ReadResourceRequest::new(ReadResourceRequestParams::new(uri)),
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

    /// Ends the connection, which closes its transport.
    pub async fn close(self) {
        let _ = self.client.cancel().await;
    }
}
