//! The iroh transport: the identical contract router served over iroh,
//! with the management routes a peer that manages this Server reaches.
//! Each accepted bi-stream carries one HTTP/1.1 connection. Only a peer
//! with a standing grant or on the account is let in, and each stream
//! checks that again; any other dial is refused and leaves a knock.

use std::collections::HashMap;
use std::time::{Duration, Instant};

use anyhow::Result;
use axum::Router;
use futures_util::stream::BoxStream;
use hyper::server::conn::http1;
use hyper_util::rt::TokioIo;
use hyper_util::service::TowerToHyperService;
use iroh::address_lookup::{
    AddressLookup, AddressLookupBuilder, AddressLookupBuilderError, EndpointData, Error, Item,
    UserData,
};
use iroh::endpoint::Connection;
use iroh::{Endpoint, EndpointId, SecretKey};
use iroh_mdns_address_lookup::MdnsAddressLookup;

use crate::contract::{IROH_ALPN, KNOCK_ALPN, MDNS_SERVICE};
use crate::events::LocalEvent;
use crate::knocks::Knock;
use crate::link::{self, Standing};
use crate::state::SharedState;
use crate::{grants, knocks, paths};

const ASK_SPACING: Duration = Duration::from_secs(30);

/// The least time between two asks that each reopen a peer's refusal.
const RESET_SPACING: Duration = Duration::from_secs(600);

const NAME_WITHIN: Duration = Duration::from_secs(2);

const NAME_BYTES: usize = 256;

const NAME_CHARS: usize = 64;

/// The device keypair, created on first run. The public half is the
/// device's identity everywhere: grants, pairing, the directory service.
pub fn secret_key() -> Result<SecretKey> {
    load_key(paths::secret_key_file())
}

/// The client-side keypair for this binary's own dial subcommands.
pub fn client_secret_key() -> Result<SecretKey> {
    load_key(paths::client_key_file())
}

fn load_key(path: std::path::PathBuf) -> Result<SecretKey> {
    if let Ok(bytes) = std::fs::read(&path) {
        return Ok(SecretKey::from_bytes(bytes.as_slice().try_into()?));
    }
    let key = SecretKey::generate();
    std::fs::write(&path, key.to_bytes())?;
    Ok(key)
}

/// mDNS runs beside the n0 preset's DNS lookup, under the Servers' own
/// service, so two devices on one LAN find each other with no internet at
/// all — the offline guarantee's same-network case.
pub async fn bind(key: SecretKey) -> Result<Endpoint> {
    let name: String = crate::link::hostname()
        .chars()
        .scan(0, |bytes, c| {
            *bytes += c.len_utf8();
            (*bytes <= UserData::MAX_LENGTH).then_some(c)
        })
        .collect();
    let endpoint = Endpoint::builder(iroh::endpoint::presets::N0)
        .secret_key(key)
        .address_lookup(Named(name.parse()?))
        .alpns(vec![IROH_ALPN.to_vec(), KNOCK_ALPN.to_vec()])
        .bind()
        .await?;
    Ok(endpoint)
}

/// The mDNS lookup that names this computer in its record, so a computer
/// on the network lists the Server by name. The name goes out on the
/// network alone: the relay's DNS record carries none.
#[derive(Debug)]
struct Named(UserData);

#[derive(Debug)]
struct NamedLookup {
    mdns: MdnsAddressLookup,
    name: UserData,
}

impl AddressLookupBuilder for Named {
    fn into_address_lookup(
        self,
        endpoint: &Endpoint,
    ) -> Result<impl AddressLookup, AddressLookupBuilderError> {
        Ok(NamedLookup {
            mdns: MdnsAddressLookup::builder()
                .service_name(MDNS_SERVICE)
                .build(endpoint.id())?,
            name: self.0,
        })
    }
}

impl AddressLookup for NamedLookup {
    fn publish(&self, data: &EndpointData) {
        self.mdns
            .publish(&data.clone().with_user_data(self.name.clone()));
    }

    fn resolve(&self, endpoint_id: EndpointId) -> Option<BoxStream<'static, Result<Item, Error>>> {
        self.mdns.resolve(endpoint_id)
    }
}

pub async fn serve(endpoint: Endpoint, router: Router, state: SharedState) {
    while let Some(incoming) = endpoint.accept().await {
        let router = router.clone();
        let state = state.clone();
        tokio::spawn(async move {
            match incoming.await {
                Ok(conn) => serve_connection(conn, router, state).await,
                Err(e) => tracing::debug!("iroh handshake failed: {e}"),
            }
        });
    }
}

#[derive(Default)]
pub struct Asks(std::sync::Mutex<HashMap<String, Asked>>);

struct Asked {
    counted: Instant,
    reset: Option<Instant>,
}

impl Asks {
    fn counts(&self, peer: &str, refused: bool) -> bool {
        let mut asks = self.0.lock().unwrap();
        asks.retain(|_, asked| {
            asked.counted.elapsed() < ASK_SPACING
                || asked.reset.is_some_and(|at| at.elapsed() < RESET_SPACING)
        });
        let earlier = asks.get(peer);
        if earlier.is_some_and(|asked| asked.counted.elapsed() < ASK_SPACING) {
            return false;
        }
        let reset = earlier.and_then(|asked| asked.reset);
        if refused && reset.is_some_and(|at| at.elapsed() < RESET_SPACING) {
            return false;
        }
        let now = Instant::now();
        asks.insert(
            peer.to_owned(),
            Asked {
                counted: now,
                reset: if refused { Some(now) } else { reset },
            },
        );
        true
    }
}

async fn serve_connection(conn: Connection, router: Router, state: SharedState) {
    let dial = Instant::now();
    let remote = conn.remote_id();
    let peer = remote.to_string();
    let off = if grants::is_granted(&remote) {
        None
    } else {
        match link::standing(&state, &peer, dial).await {
            Standing::OnAccount => {
                if let Err(e) = knocks::forget(&peer) {
                    tracing::error!("removing the knock of account peer {peer} failed: {e}");
                }
                None
            }
            Standing::Off { confirmed } => Some(confirmed),
        }
    };
    if conn.alpn() == KNOCK_ALPN {
        let name = match off {
            Some(_) => name_of(&conn).await,
            None => None,
        };
        conn.close(0u32.into(), b"asked");
        if let Some(confirmed) = off {
            let asked = knocks::ask(&peer, name, |knock| {
                state.asks.counts(&peer, knock.approved == Some(false))
            });
            match asked {
                Ok(Some(knock)) => {
                    tracing::info!("peer {remote} asks again to be let in");
                    raise(&state, knock, dial, confirmed, true);
                }
                Ok(None) => {}
                Err(e) => tracing::error!("recording knock failed: {e}"),
            }
        }
        return;
    }
    if let Some(confirmed) = off {
        conn.close(1u32.into(), b"not_approved");
        if state.account.listed_before(&peer) {
            tracing::info!("refusing former account peer {remote}");
            return;
        }
        tracing::info!("refusing ungranted peer {remote}; its knock is recorded");
        match knocks::record(&peer) {
            Ok((knock, true)) => raise(&state, knock, dial, confirmed, false),
            Ok((_, false)) => {}
            Err(e) => tracing::error!("recording knock failed: {e}"),
        }
        return;
    }
    tracing::info!("peer {remote} connected");
    let now = crate::clock::unix_now();
    state
        .peers
        .lock()
        .unwrap()
        .entry(peer.clone())
        .or_insert_with(|| crate::state::PeerLink {
            since: now,
            conns: Vec::new(),
        })
        .conns
        .push(conn.clone());

    // Every request of this connection carries the peer it came from, so
    // the surfaces list can say which models each peer holds.
    let router = router.layer(axum::Extension(crate::server::Peer(peer.clone())));
    while let Ok((send, recv)) = conn.accept_bi().await {
        if !link::allowed(&state, &peer) {
            tracing::info!("peer {remote} is no longer allowed; its connections close");
            state.drop_peer(&peer);
            break;
        }
        let service = TowerToHyperService::new(router.clone());
        tokio::spawn(async move {
            let io = TokioIo::new(tokio::io::join(recv, send));
            if let Err(e) = http1::Builder::new().serve_connection(io, service).await {
                tracing::debug!("iroh http connection ended: {e}");
            }
        });
    }
    let mut peers = state.peers.lock().unwrap();
    if let Some(link) = peers.get_mut(&peer) {
        link.conns
            .retain(|held| held.stable_id() != conn.stable_id());
        if link.conns.is_empty() {
            peers.remove(&peer);
        }
    }
    drop(peers);
    tracing::info!("peer {remote} disconnected");
}

fn raise(state: &SharedState, knock: Knock, dial: Instant, confirmed: bool, ask: bool) {
    if confirmed {
        state.events.local(LocalEvent::PeerKnock { knock });
        return;
    }
    let state = state.clone();
    tokio::spawn(async move {
        let peer = knock.endpoint_id;
        let off = match link::confirm(&state, &peer, dial).await {
            Some(true) => {
                if let Err(e) = knocks::forget(&peer) {
                    tracing::error!("removing the knock of account peer {peer} failed: {e}");
                }
                state.events.local(LocalEvent::KnocksChanged);
                return;
            }
            Some(false) => true,
            None => false,
        };
        let waiting = knocks::list()
            .into_iter()
            .find(|knock| knock.endpoint_id == peer && knock.approved.is_none());
        match waiting {
            Some(knock) if off || ask => state.events.local(LocalEvent::PeerKnock { knock }),
            _ => state.events.local(LocalEvent::KnocksChanged),
        }
    });
}

async fn name_of(conn: &Connection) -> Option<String> {
    let read = async {
        let mut stream = conn.accept_uni().await.ok()?;
        let mut bytes = vec![0u8; NAME_BYTES];
        let mut len = 0;
        while len < NAME_BYTES {
            match stream.read(&mut bytes[len..]).await.ok()? {
                Some(read) => len += read,
                None => break,
            }
        }
        bytes.truncate(len);
        Some(bytes)
    };
    let bytes = tokio::time::timeout(NAME_WITHIN, read)
        .await
        .ok()
        .flatten()?;
    let kept: String = String::from_utf8_lossy(&bytes)
        .chars()
        .filter(|c| c.is_alphanumeric() || " -_.'()".contains(*c))
        .collect();
    let name: String = kept
        .split(' ')
        .filter(|word| !word.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .take(NAME_CHARS)
        .collect();
    let name = name.trim_end().to_owned();
    (!name.is_empty()).then_some(name)
}
