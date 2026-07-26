//! A one-file HTTP origin for the downloader tests.
//!
//! Small enough not to be worth a dependency, and it does the one thing a
//! canned mock crate would not: let a test decide, per server, whether `Range`
//! is honoured. Resume behaviour against a range-ignoring proxy is exactly the
//! case that corrupts a file if it is handled wrong.

use std::net::SocketAddr;
use std::sync::{Arc, Mutex};

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RangeSupport {
    /// Answers `206 Partial Content` — Hugging Face's behaviour.
    Honour,
    /// Answers `200 OK` with the whole body, ignoring the header. Some
    /// corporate proxies do this.
    Ignore,
}

pub struct TestServer {
    pub addr: SocketAddr,
    requests: Arc<Mutex<Vec<String>>>,
}

impl TestServer {
    pub async fn start(body: Vec<u8>, range: RangeSupport) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").await.expect("can bind a loopback port");
        let addr = listener.local_addr().expect("bound socket has an address");
        let requests = Arc::new(Mutex::new(Vec::new()));

        let log = Arc::clone(&requests);
        tokio::spawn(async move {
            loop {
                let Ok((mut socket, _)) = listener.accept().await else { return };
                let body = body.clone();
                let log = Arc::clone(&log);

                tokio::spawn(async move {
                    let mut request = Vec::new();
                    let mut buffer = [0u8; 1024];
                    // Headers only; these tests never send a request body.
                    while !request.windows(4).any(|w| w == b"\r\n\r\n") {
                        match socket.read(&mut buffer).await {
                            Ok(0) | Err(_) => return,
                            Ok(n) => request.extend_from_slice(&buffer[..n]),
                        }
                    }

                    let text = String::from_utf8_lossy(&request).into_owned();
                    log.lock().expect("test log mutex").push(text.clone());

                    let response = build_response(&text, &body, range);
                    let _ = socket.write_all(&response).await;
                    let _ = socket.flush().await;
                });
            }
        });

        Self { addr, requests }
    }

    pub fn url(&self, path: &str) -> String {
        format!("http://{}{path}", self.addr)
    }

    pub fn request_count(&self) -> usize {
        self.requests.lock().expect("test log mutex").len()
    }

    /// Every `Range` header value the server was sent, in order.
    pub fn range_headers(&self) -> Vec<String> {
        self.requests
            .lock()
            .expect("test log mutex")
            .iter()
            .filter_map(|request| {
                request.lines().find_map(|line| {
                    line.to_ascii_lowercase()
                        .strip_prefix("range:")
                        .map(|value| value.trim().to_owned())
                })
            })
            .collect()
    }
}

fn build_response(request: &str, body: &[u8], range: RangeSupport) -> Vec<u8> {
    let requested_start = request.lines().find_map(|line| {
        let lower = line.to_ascii_lowercase();
        let value = lower.strip_prefix("range:")?;
        let start = value.trim().strip_prefix("bytes=")?.split('-').next()?;
        start.trim().parse::<usize>().ok()
    });

    let mut response = Vec::new();
    match requested_start {
        Some(start) if range == RangeSupport::Honour && start < body.len() => {
            let slice = &body[start..];
            let end = body.len() - 1;
            let total = body.len();
            response.extend_from_slice(
                format!(
                    "HTTP/1.1 206 Partial Content\r\n\
                     Content-Length: {}\r\n\
                     Content-Range: bytes {start}-{end}/{total}\r\n\
                     Connection: close\r\n\r\n",
                    slice.len()
                )
                .as_bytes(),
            );
            response.extend_from_slice(slice);
        }
        _ => {
            response.extend_from_slice(
                format!(
                    "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                    body.len()
                )
                .as_bytes(),
            );
            response.extend_from_slice(body);
        }
    }
    response
}

/// Deterministic filler — a real GGUF's bytes are irrelevant here, only that
/// the same input always hashes to the same thing.
pub fn deterministic_body(len: usize) -> Vec<u8> {
    (0..len).map(|i| (i.wrapping_mul(31).wrapping_add(7) % 251) as u8).collect()
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    hex::encode(hasher.finalize())
}
