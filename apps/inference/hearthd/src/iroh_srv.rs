//! The iroh transport: the identical contract router served over iroh.
//! Each accepted bi-stream carries one HTTP/1.1 connection; a peer without
//! a grant is disconnected after the handshake.

use anyhow::Result;
use axum::Router;
use hyper::server::conn::http1;
use hyper_util::rt::TokioIo;
use hyper_util::service::TowerToHyperService;
use iroh::endpoint::Connection;
use iroh::{Endpoint, SecretKey};

use crate::contract::IROH_ALPN;
use crate::grants;
use crate::paths;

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

/// An ungranted peer knocking. `approve == true` creates a standing grant.
pub struct ConsentRequest {
    pub peer: String,
    pub reply: tokio::sync::oneshot::Sender<bool>,
}

pub type ConsentTx = tokio::sync::mpsc::Sender<ConsentRequest>;

pub async fn serve(
    endpoint: Endpoint,
    router: Router,
    state: crate::state::SharedState,
    consent: Option<ConsentTx>,
) {
    while let Some(incoming) = endpoint.accept().await {
        let router = router.clone();
        let state = state.clone();
        let consent = consent.clone();
        tokio::spawn(async move {
            match incoming.await {
                Ok(conn) => serve_connection(conn, router, state, consent).await,
                Err(e) => tracing::debug!("iroh handshake failed: {e}"),
            }
        });
    }
}

async fn serve_connection(
    conn: Connection,
    router: Router,
    state: crate::state::SharedState,
    consent: Option<ConsentTx>,
) {
    let remote = conn.remote_id();
    if !grants::is_granted(&remote) && !ask_consent(consent, &remote).await {
        tracing::info!("rejecting ungranted peer {remote}");
        conn.close(1u32.into(), b"no grant");
        return;
    }
    tracing::info!("peer {remote} connected");
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    state.peers.lock().unwrap().insert(remote.to_string(), now);

    while let Ok((send, recv)) = conn.accept_bi().await {
        let service = TowerToHyperService::new(router.clone());
        tokio::spawn(async move {
            let io = TokioIo::new(tokio::io::join(recv, send));
            if let Err(e) = http1::Builder::new().serve_connection(io, service).await {
                tracing::debug!("iroh http connection ended: {e}");
            }
        });
    }
    state.peers.lock().unwrap().remove(&remote.to_string());
    tracing::info!("peer {remote} disconnected");
}

/// Hold the connection while the shell asks the person at the machine.
/// No shell, no answer, or a decline all mean no. Approval writes the
/// standing grant before the connection proceeds.
async fn ask_consent(consent: Option<ConsentTx>, remote: &iroh::EndpointId) -> bool {
    let Some(tx) = consent else { return false };
    let (reply, answer) = tokio::sync::oneshot::channel();
    let sent = tx
        .send(ConsentRequest {
            peer: remote.to_string(),
            reply,
        })
        .await
        .is_ok();
    if !sent {
        return false;
    }
    let approved = tokio::time::timeout(std::time::Duration::from_secs(120), answer)
        .await
        .ok()
        .and_then(|r| r.ok())
        .unwrap_or(false);
    if approved {
        if let Err(e) = grants::add(&remote.to_string()) {
            tracing::error!("writing grant failed: {e}");
            return false;
        }
    }
    approved
}
