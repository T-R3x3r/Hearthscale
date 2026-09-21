//! The iroh transport: the identical contract router served over iroh.
//! Each accepted bi-stream carries one HTTP/1.1 connection. A peer without
//! a grant is refused the moment it dials, and its knock is recorded for
//! whichever surface answers it; the peer connects on its next dial after
//! the grant is written.

use anyhow::Result;
use axum::Router;
use hyper::server::conn::http1;
use hyper_util::rt::TokioIo;
use hyper_util::service::TowerToHyperService;
use iroh::endpoint::Connection;
use iroh::{Endpoint, SecretKey};

use crate::contract::IROH_ALPN;
use crate::events::LocalEvent;
use crate::{grants, knocks, paths};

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

/// mDNS runs beside the n0 preset's DNS lookup, so two devices on one LAN
/// find each other with no internet at all — the offline guarantee's
/// same-network case.
pub async fn bind(key: SecretKey) -> Result<Endpoint> {
    let endpoint = Endpoint::builder(iroh::endpoint::presets::N0)
        .secret_key(key)
        .address_lookup(iroh_mdns_address_lookup::MdnsAddressLookup::builder())
        .alpns(vec![IROH_ALPN.to_vec()])
        .bind()
        .await?;
    Ok(endpoint)
}

pub async fn serve(endpoint: Endpoint, router: Router, state: crate::state::SharedState) {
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

async fn serve_connection(conn: Connection, router: Router, state: crate::state::SharedState) {
    let remote = conn.remote_id();
    if !grants::is_granted(&remote) {
        tracing::info!("refusing ungranted peer {remote}; its knock is recorded");
        match knocks::record(&remote.to_string()) {
            Ok(knock) => state.events.local(LocalEvent::PeerKnock { knock }),
            Err(e) => tracing::error!("recording knock failed: {e}"),
        }
        conn.close(1u32.into(), b"not_approved");
        return;
    }
    tracing::info!("peer {remote} connected");
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    state.peers.lock().unwrap().insert(
        remote.to_string(),
        crate::state::PeerLink {
            since: now,
            conn: conn.clone(),
        },
    );

    // Every request of this connection carries the peer it came from, so
    // the surfaces list can say which models each granted peer holds.
    let router = router.layer(axum::Extension(crate::server::Peer(remote.to_string())));
    while let Ok((send, recv)) = conn.accept_bi().await {
        let service = TowerToHyperService::new(router.clone());
        tokio::spawn(async move {
            let io = TokioIo::new(tokio::io::join(recv, send));
            if let Err(e) = http1::Builder::new().serve_connection(io, service).await {
                tracing::debug!("iroh http connection ended: {e}");
            }
        });
    }
    let held = state
        .peers
        .lock()
        .unwrap()
        .get(&remote.to_string())
        .is_some_and(|link| link.conn.stable_id() == conn.stable_id());
    if held {
        state.peers.lock().unwrap().remove(&remote.to_string());
    }
    tracing::info!("peer {remote} disconnected");
}
