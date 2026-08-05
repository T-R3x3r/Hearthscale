#![allow(dead_code)] // Shared by several test binaries; each uses a subset.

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

/// An SSE origin, for the engine tests.
///
/// Separate from [`TestServer`] because the interesting behaviour is the
/// opposite one: this server writes slowly, in pieces the test chooses, and
/// records whether it managed to finish. That last part is what proves a
/// cancel actually reached `llama-server` rather than merely being ignored
/// locally — the write fails once the client hangs up.
pub struct SseServer {
    pub addr: SocketAddr,
    finished: Arc<std::sync::atomic::AtomicBool>,
}

impl SseServer {
    /// `pieces` are written verbatim, in order, with `gap` between them, so a
    /// test can split one SSE event across two TCP writes.
    pub async fn start(pieces: Vec<String>, gap: std::time::Duration) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").await.expect("can bind a loopback port");
        let addr = listener.local_addr().expect("bound socket has an address");
        let finished = Arc::new(std::sync::atomic::AtomicBool::new(false));

        let flag = Arc::clone(&finished);
        tokio::spawn(async move {
            let Ok((mut socket, _)) = listener.accept().await else { return };

            let mut request = Vec::new();
            let mut buffer = [0u8; 1024];
            while !request.windows(4).any(|w| w == b"\r\n\r\n") {
                match socket.read(&mut buffer).await {
                    Ok(0) | Err(_) => return,
                    Ok(n) => request.extend_from_slice(&buffer[..n]),
                }
            }

            // Chunked so there is no Content-Length to end the body early.
            let headers = "HTTP/1.1 200 OK\r\n\
                           Content-Type: text/event-stream\r\n\
                           Transfer-Encoding: chunked\r\n\
                           Connection: close\r\n\r\n";
            if socket.write_all(headers.as_bytes()).await.is_err() {
                return;
            }

            for piece in pieces {
                tokio::time::sleep(gap).await;
                let chunk = format!("{:x}\r\n{piece}\r\n", piece.len());
                if socket.write_all(chunk.as_bytes()).await.is_err() {
                    // The client hung up — exactly what a cancel looks like
                    // from llama-server's side.
                    return;
                }
                if socket.flush().await.is_err() {
                    return;
                }
            }

            let _ = socket.write_all(b"0\r\n\r\n").await;
            let _ = socket.flush().await;
            flag.store(true, std::sync::atomic::Ordering::SeqCst);
        });

        Self { addr, finished }
    }

    pub fn base_url(&self) -> String {
        format!("http://{}", self.addr)
    }

    /// True only if every piece was written. False after a cancel.
    pub fn finished_streaming(&self) -> bool {
        self.finished.load(std::sync::atomic::Ordering::SeqCst)
    }
}

/// An engine whose answers are scripted per request, for the agent-loop
/// tests: response N is served to the Nth `POST /v1/chat/completions`, and
/// every request body is recorded so a test can assert what the loop actually
/// sent back — the tool result, the accumulated history, the tools array.
pub struct ScriptedEngine {
    pub addr: SocketAddr,
    bodies: Arc<Mutex<Vec<String>>>,
}

impl ScriptedEngine {
    pub async fn start(responses: Vec<Vec<String>>) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").await.expect("can bind a loopback port");
        let addr = listener.local_addr().expect("bound socket has an address");
        let bodies = Arc::new(Mutex::new(Vec::new()));

        let log = Arc::clone(&bodies);
        tokio::spawn(async move {
            let mut served = 0usize;
            loop {
                let Ok((mut socket, _)) = listener.accept().await else { return };
                let Some(pieces) = responses.get(served).cloned() else { return };
                served += 1;
                let log = Arc::clone(&log);

                // Sequential on purpose: the loop makes one request at a time,
                // and serving in accept order is what maps response N to
                // request N.
                let mut request = Vec::new();
                let mut buffer = [0u8; 4096];
                let body_start = loop {
                    match socket.read(&mut buffer).await {
                        Ok(0) | Err(_) => break None,
                        Ok(n) => request.extend_from_slice(&buffer[..n]),
                    }
                    if let Some(split) = request.windows(4).position(|w| w == b"\r\n\r\n") {
                        break Some(split + 4);
                    }
                };
                let Some(body_start) = body_start else { continue };

                let header_text = String::from_utf8_lossy(&request[..body_start]).into_owned();
                let content_length: usize = header_text
                    .lines()
                    .find_map(|line| {
                        line.to_ascii_lowercase()
                            .strip_prefix("content-length:")
                            .and_then(|v| v.trim().parse().ok())
                    })
                    .unwrap_or(0);
                while request.len() < body_start + content_length {
                    match socket.read(&mut buffer).await {
                        Ok(0) | Err(_) => break,
                        Ok(n) => request.extend_from_slice(&buffer[..n]),
                    }
                }
                log.lock()
                    .expect("test log mutex")
                    .push(String::from_utf8_lossy(&request[body_start..]).into_owned());

                let headers = "HTTP/1.1 200 OK\r\n\
                               Content-Type: text/event-stream\r\n\
                               Transfer-Encoding: chunked\r\n\
                               Connection: close\r\n\r\n";
                if socket.write_all(headers.as_bytes()).await.is_err() {
                    continue;
                }
                for piece in pieces {
                    let chunk = format!("{:x}\r\n{piece}\r\n", piece.len());
                    if socket.write_all(chunk.as_bytes()).await.is_err() {
                        break;
                    }
                }
                let _ = socket.write_all(b"0\r\n\r\n").await;
                let _ = socket.flush().await;
            }
        });

        Self { addr, bodies }
    }

    pub fn base_url(&self) -> String {
        format!("http://{}", self.addr)
    }

    pub fn request_bodies(&self) -> Vec<String> {
        self.bodies.lock().expect("test log mutex").clone()
    }
}

/// A server that answers everything with one status and body.
pub async fn start_failing_server(status_line: &'static str, body: &'static str) -> SocketAddr {
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("can bind a loopback port");
    let addr = listener.local_addr().expect("bound socket has an address");

    tokio::spawn(async move {
        loop {
            let Ok((mut socket, _)) = listener.accept().await else { return };
            let mut buffer = [0u8; 1024];
            let _ = socket.read(&mut buffer).await;
            let response = format!(
                "{status_line}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            );
            let _ = socket.write_all(response.as_bytes()).await;
        }
    });

    addr
}

/// A server that fails the first `drop_first` requests part-way through the
/// body, then behaves. Models the failure that actually happened: the
/// Qwen3-14B fetch died at 90% with a transport error.
///
/// Honours `Range`, so a retry resumes rather than starting over — which is
/// the property under test.
pub struct FlakyServer {
    pub addr: SocketAddr,
    requests: Arc<Mutex<Vec<String>>>,
}

impl FlakyServer {
    pub async fn start(body: Vec<u8>, drop_first: usize) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").await.expect("can bind a loopback port");
        let addr = listener.local_addr().expect("bound socket has an address");
        let requests = Arc::new(Mutex::new(Vec::new()));
        let log = Arc::clone(&requests);
        let served = Arc::new(Mutex::new(0usize));

        tokio::spawn(async move {
            loop {
                let Ok((mut socket, _)) = listener.accept().await else { return };
                let body = body.clone();
                let log = Arc::clone(&log);
                let served = Arc::clone(&served);

                tokio::spawn(async move {
                    let mut request = Vec::new();
                    let mut buffer = [0u8; 1024];
                    while !request.windows(4).any(|w| w == b"\r\n\r\n") {
                        match socket.read(&mut buffer).await {
                            Ok(0) | Err(_) => return,
                            Ok(n) => request.extend_from_slice(&buffer[..n]),
                        }
                    }
                    let text = String::from_utf8_lossy(&request).into_owned();
                    let index = {
                        let mut n = served.lock().expect("test counter");
                        *n += 1;
                        *n - 1
                    };
                    log.lock().expect("test log mutex").push(text.clone());

                    let start = range_start(&text).unwrap_or(0).min(body.len());
                    let slice = &body[start..];

                    let header = if start > 0 {
                        format!(
                            "HTTP/1.1 206 Partial Content\r\nContent-Length: {}\r\nContent-Range: bytes {start}-{}/{}\r\nConnection: close\r\n\r\n",
                            slice.len(),
                            body.len() - 1,
                            body.len()
                        )
                    } else {
                        format!(
                            "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                            slice.len()
                        )
                    };
                    if socket.write_all(header.as_bytes()).await.is_err() {
                        return;
                    }

                    if index < drop_first {
                        // Send a third of what was promised, then hang up.
                        let cut = slice.len() / 3;
                        let _ = socket.write_all(&slice[..cut]).await;
                        let _ = socket.flush().await;
                        return;
                    }

                    let _ = socket.write_all(slice).await;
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

    pub fn range_headers(&self) -> Vec<String> {
        self.requests
            .lock()
            .expect("test log mutex")
            .iter()
            .filter_map(|r| {
                r.lines().find_map(|l| {
                    l.to_ascii_lowercase().strip_prefix("range:").map(|v| v.trim().to_owned())
                })
            })
            .collect()
    }
}

/// Sends headers and a little body, then goes quiet forever without closing —
/// the stall case, which is not the same as a drop.
pub async fn start_stalling_server(body: Vec<u8>) -> SocketAddr {
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("can bind a loopback port");
    let addr = listener.local_addr().expect("bound socket has an address");

    tokio::spawn(async move {
        loop {
            let Ok((mut socket, _)) = listener.accept().await else { return };
            let body = body.clone();
            tokio::spawn(async move {
                let mut request = Vec::new();
                let mut buffer = [0u8; 1024];
                while !request.windows(4).any(|w| w == b"\r\n\r\n") {
                    match socket.read(&mut buffer).await {
                        Ok(0) | Err(_) => return,
                        Ok(n) => request.extend_from_slice(&buffer[..n]),
                    }
                }
                let header = format!(
                    "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                    body.len()
                );
                let _ = socket.write_all(header.as_bytes()).await;
                let _ = socket.write_all(&body[..body.len() / 4]).await;
                let _ = socket.flush().await;
                // Hold the connection open, sending nothing. Never close.
                std::future::pending::<()>().await;
            });
        }
    });

    addr
}

fn range_start(request: &str) -> Option<usize> {
    request.lines().find_map(|line| {
        let lower = line.to_ascii_lowercase();
        let value = lower.strip_prefix("range:")?;
        value.trim().strip_prefix("bytes=")?.split('-').next()?.trim().parse().ok()
    })
}
