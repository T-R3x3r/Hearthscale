//! CLI client side: dial a device over iroh (or loopback) and speak the
//! contract. Exists so a paired-device setup can be proven and driven
//! before any other surface exists.

use std::str::FromStr;

use anyhow::{Context, Result};
use futures_util::StreamExt;
use http_body_util::{BodyExt, Full};
use hyper::body::Bytes;
use hyper::Request;
use hyper_util::rt::TokioIo;
use iroh::{Endpoint, EndpointId};
use serde_json::json;

use crate::contract::{CONTRACT_VERSION, IROH_ALPN, LOOPBACK_PORT};

/// One HTTP/1.1 request over a fresh iroh bi-stream; returns the response
/// body as a byte stream.
async fn iroh_request(
    node: &str,
    method: &str,
    path: &str,
    body: serde_json::Value,
) -> Result<impl futures_util::Stream<Item = Result<Bytes>>> {
    let id = EndpointId::from_str(node).context("parsing endpoint id")?;
    let endpoint = Endpoint::builder(iroh::endpoint::presets::N0)
        .secret_key(crate::iroh_srv::client_secret_key()?)
        .address_lookup(iroh_mdns_address_lookup::MdnsAddressLookup::builder())
        .bind()
        .await?;
    let conn = endpoint.connect(id, IROH_ALPN).await?;
    let (send, recv) = conn.open_bi().await?;
    let io = TokioIo::new(tokio::io::join(recv, send));
    let (mut sender, http_conn) = hyper::client::conn::http1::handshake(io).await?;
    tokio::spawn(http_conn);

    let req = Request::builder()
        .method(method)
        .uri(path)
        .header("host", "hearthd")
        .header("content-type", "application/json")
        .body(Full::new(Bytes::from(body.to_string())))?;
    let resp = sender.send_request(req).await?;
    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.into_body().collect().await?.to_bytes();
        anyhow::bail!("{status}: {}", String::from_utf8_lossy(&body));
    }

    // The endpoint and connection must live as long as the body stream;
    // dropping them tears the connection down mid-response.
    let guard = (endpoint, conn);
    Ok(resp.into_body().into_data_stream().map(move |r| {
        let _ = &guard;
        r.map_err(Into::into)
    }))
}

async fn loopback_request(
    method: &str,
    path: &str,
    body: serde_json::Value,
) -> Result<impl futures_util::Stream<Item = Result<Bytes>>> {
    let client = reqwest::Client::new();
    let url = format!("http://127.0.0.1:{LOOPBACK_PORT}{path}");
    let req = match method {
        "POST" => client.post(url).json(&body),
        _ => client.get(url),
    }
    .bearer_auth(crate::token::token()?);
    let resp = req.send().await?;
    if !resp.status().is_success() {
        let status = resp.status();
        anyhow::bail!("{status}: {}", resp.text().await.unwrap_or_default());
    }
    Ok(resp.bytes_stream().map(|r| r.map_err(Into::into)))
}

/// Whether a daemon already answers on the well-known port.
pub async fn running() -> bool {
    loopback("POST", "/hello", json!({ "contractVersion": CONTRACT_VERSION }))
        .await
        .is_ok()
}

/// One loopback request answered as JSON.
pub async fn loopback(method: &str, path: &str, body: serde_json::Value) -> Result<serde_json::Value> {
    let bytes = request(None, method, path, body).await?;
    if bytes.is_empty() {
        return Ok(serde_json::Value::Null);
    }
    Ok(serde_json::from_slice(&bytes)?)
}

async fn request(
    node: Option<&str>,
    method: &str,
    path: &str,
    body: serde_json::Value,
) -> Result<Vec<u8>> {
    let mut out = Vec::new();
    match node {
        Some(node) => {
            let mut stream = Box::pin(iroh_request(node, method, path, body).await?);
            while let Some(chunk) = stream.next().await {
                out.extend_from_slice(&chunk?);
            }
        }
        None => {
            let mut stream = Box::pin(loopback_request(method, path, body).await?);
            while let Some(chunk) = stream.next().await {
                out.extend_from_slice(&chunk?);
            }
        }
    }
    Ok(out)
}

pub async fn hello(node: Option<&str>) -> Result<()> {
    let body = json!({ "contractVersion": CONTRACT_VERSION });
    let resp = request(node, "POST", "/hello", body).await?;
    println!("{}", String::from_utf8_lossy(&resp));
    Ok(())
}

/// Stream a chat completion, printing content deltas as they arrive.
pub async fn chat(node: Option<&str>, model: &str, prompt: &str) -> Result<()> {
    let body = json!({
        "model": model,
        "messages": [{ "role": "user", "content": prompt }],
        "stream": true,
    });

    let mut buf = String::new();
    let print_events = |data: &[u8], buf: &mut String| {
        buf.push_str(&String::from_utf8_lossy(data));
        while let Some(pos) = buf.find('\n') {
            let line = buf[..pos].trim().to_string();
            buf.drain(..=pos);
            let Some(payload) = line.strip_prefix("data: ") else {
                continue;
            };
            if payload == "[DONE]" {
                continue;
            }
            if let Ok(v) = serde_json::from_str::<serde_json::Value>(payload) {
                if let Some(token) = v["choices"][0]["delta"]["content"].as_str() {
                    print!("{token}");
                    use std::io::Write;
                    let _ = std::io::stdout().flush();
                }
            }
        }
    };

    match node {
        Some(node) => {
            let mut stream =
                Box::pin(iroh_request(node, "POST", "/v1/chat/completions", body).await?);
            while let Some(chunk) = stream.next().await {
                print_events(&chunk?, &mut buf);
            }
        }
        None => {
            let mut stream =
                Box::pin(loopback_request("POST", "/v1/chat/completions", body).await?);
            while let Some(chunk) = stream.next().await {
                print_events(&chunk?, &mut buf);
            }
        }
    }
    println!();
    Ok(())
}
