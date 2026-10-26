//! The Servers on this computer's network: each that answers mDNS under
//! the Servers' own service, by its endpoint id and the name its computer
//! gives. The listener advertises nothing.

use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};

use contract::models::RemoteServer;
use futures_util::StreamExt;
use iroh::{EndpointId, SecretKey};
use iroh_mdns_address_lookup::{DiscoveryEvent, MdnsAddressLookup};

use crate::hearthd::MDNS_SERVICE;

pub struct Nearby {
    servers: Arc<Mutex<BTreeMap<EndpointId, String>>>,
    _mdns: MdnsAddressLookup,
}

impl Nearby {
    /// Starts listening; the reason in words when the network allows
    /// neither IPv4 nor IPv6 multicast.
    pub async fn listen() -> Result<Nearby, String> {
        let mdns = MdnsAddressLookup::builder()
            .service_name(MDNS_SERVICE)
            .advertise(false)
            .build(SecretKey::generate().public())
            .map_err(|e| e.to_string())?;
        let servers: Arc<Mutex<BTreeMap<EndpointId, String>>> = Arc::default();
        let mut events = mdns.subscribe().await;
        let held = servers.clone();
        tokio::spawn(async move {
            while let Some(event) = events.next().await {
                let mut servers = held.lock().unwrap_or_else(|e| e.into_inner());
                match event {
                    DiscoveryEvent::Discovered { endpoint_info, .. } => {
                        if let Some(name) = endpoint_info.data.user_data() {
                            servers.insert(endpoint_info.endpoint_id, name.to_string());
                        }
                    }
                    DiscoveryEvent::Expired { endpoint_id } => {
                        servers.remove(&endpoint_id);
                    }
                    _ => {}
                }
            }
        });
        Ok(Nearby {
            servers,
            _mdns: mdns,
        })
    }

    /// Each Server heard and not yet expired, by endpoint id.
    pub fn servers(&self) -> Vec<RemoteServer> {
        let servers = self.servers.lock().unwrap_or_else(|e| e.into_inner());
        servers
            .iter()
            .map(|(id, name)| RemoteServer {
                endpoint_id: id.to_string(),
                name: name.clone(),
            })
            .collect()
    }
}
