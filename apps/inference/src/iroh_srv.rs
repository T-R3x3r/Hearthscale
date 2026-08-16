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

pub async fn bind(key: SecretKey) -> Result<Endpoint> {
    let endpoint = Endpoint::builder(iroh::endpoint::presets::N0)
        .secret_key(key)
        .alpns(vec![IROH_ALPN.to_vec()])
        .bind()
        .await?;
    Ok(endpoint)
}

pub async fn serve(endpoint: Endpoint, router: Router) {
    while let Some(incoming) = endpoint.accept().await {
        let router = router.clone();
        tokio::spawn(async move {
            match incoming.await {
                Ok(conn) => serve_connection(conn, router).await,
                Err(e) => tracing::debug!("iroh handshake failed: {e}"),
            }
        });
    }
}

async fn serve_connection(conn: Connection, router: Router) {
    let remote = conn.remote_id();
    if !grants::is_granted(&remote) {
        tracing::info!("rejecting ungranted peer {remote}");
        conn.close(1u32.into(), b"no grant");
        return;
    }
    tracing::info!("peer {remote} connected");
    while let Ok((send, recv)) = conn.accept_bi().await {
        let service = TowerToHyperService::new(router.clone());
        tokio::spawn(async move {
            let io = TokioIo::new(tokio::io::join(recv, send));
            if let Err(e) = http1::Builder::new().serve_connection(io, service).await {
                tracing::debug!("iroh http connection ended: {e}");
            }
        });
    }
}
