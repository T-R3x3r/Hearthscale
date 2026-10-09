//! One MCP server read once, outside any connection the platform holds:
//! the handshake, its capabilities, every page of its tools and its
//! resources, and the reads of the resources a caller names, each as the
//! server answers it in JSON. `hearthscale import` reads a plugin's servers
//! so.

use rmcp::model::{
    ClientCapabilities, ClientConfig, ClientRequest, Implementation, ProtocolVersion,
    ReadResourceRequest, ReadResourceRequestParams, ServerResult,
};
use rmcp::service::RunningService;
use rmcp::{ClientHandler, RoleClient, ServiceExt};
use serde::Serialize;
use serde_json::Value;

use crate::server::{CONNECT_TIMEOUT, no_answer_words, request_words};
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

/// The items of every page of one listing, as JSON.
fn json_items<T: Serialize>(
    listed: Result<Vec<T>, rmcp::ServiceError>,
) -> Result<Vec<Value>, String> {
    Ok(listed
        .map_err(|e| request_words(&e))?
        .iter()
        .filter_map(|item| serde_json::to_value(item).ok())
        .collect())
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
        .map_err(|_| no_answer_words(CONNECT_TIMEOUT))?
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
        json_items(self.client.list_all_tools().await)
    }

    /// Every resource the server lists.
    pub async fn resources(&self) -> Result<Vec<Value>, String> {
        json_items(self.client.list_all_resources().await)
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
