//! `fetch_url` — the only Phase 2 tool on the `external` tier. Because the
//! loop runs on the device, the request originates from the user's own
//! machine and never touches Hearthscale's servers.

use std::time::Duration;

use futures_util::future::BoxFuture;
use futures_util::StreamExt;
use serde_json::{json, Value};

use super::super::policy::Tier;
use super::{clamp, clamp_line, str_arg, Tool, ToolContext};

const TIMEOUT: Duration = Duration::from_secs(30);
const MAX_BODY_BYTES: usize = 1024 * 1024;
const MAX_RESULT_BYTES: usize = 16 * 1024;

pub struct FetchUrl;

impl Tool for FetchUrl {
    fn name(&self) -> &str {
        "fetch_url"
    }

    fn description(&self) -> &str {
        "Fetch one http(s) address and return its text; HTML is reduced to readable text. This \
         is not a search engine — the address must be one you were given or read, never one you \
         guessed at from the shape of the question. Reaches the network."
    }

    fn parameters(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "url": { "type": "string", "description": "the http(s) address to fetch" },
            },
            "required": ["url"],
        })
    }

    fn tier(&self) -> Option<Tier> {
        Some(Tier::External)
    }

    fn title(&self, args: &Value) -> String {
        match args.get("url").and_then(Value::as_str) {
            Some(url) => format!("Fetching {}", clamp_line(url, 80)),
            None => "Fetching a page".to_owned(),
        }
    }

    fn run<'a>(
        &'a self,
        _ctx: &'a ToolContext,
        args: &'a Value,
    ) -> BoxFuture<'a, Result<String, String>> {
        let args = args.clone();
        Box::pin(async move {
            let url = str_arg(&args, "url")?;
            if !url.starts_with("https://") && !url.starts_with("http://") {
                return Err(format!("{url} is not an http(s) address."));
            }

            let client = reqwest::Client::builder()
                .timeout(TIMEOUT)
                .build()
                .map_err(|error| format!("could not build the HTTP client: {error}"))?;
            let response = client
                .get(url)
                .send()
                .await
                .map_err(|error| format!("could not fetch {url}: {error}"))?;

            let status = response.status();
            if !status.is_success() {
                return Err(format!("{url} answered {status}."));
            }
            let content_type = response
                .headers()
                .get(reqwest::header::CONTENT_TYPE)
                .and_then(|value| value.to_str().ok())
                .unwrap_or("")
                .to_ascii_lowercase();

            // Bounded read: a 2 GB download must stop at the cap, not after.
            let mut body: Vec<u8> = Vec::new();
            let mut stream = response.bytes_stream();
            let mut capped = false;
            while let Some(chunk) = stream.next().await {
                let chunk = chunk.map_err(|error| format!("reading {url} failed: {error}"))?;
                body.extend_from_slice(&chunk);
                if body.len() >= MAX_BODY_BYTES {
                    body.truncate(MAX_BODY_BYTES);
                    capped = true;
                    break;
                }
            }

            let text = if content_type.contains("text/html") {
                html2text::from_read(body.as_slice(), 100)
                    .map_err(|error| format!("could not read {url} as HTML: {error}"))?
            } else if content_type.starts_with("text/")
                || content_type.contains("json")
                || content_type.contains("xml")
            {
                String::from_utf8_lossy(&body).into_owned()
            } else {
                return Err(format!(
                    "{url} is {content_type}, which is not text. Only pages and text files can \
                     be fetched."
                ));
            };

            let note = if capped {
                "\n… [the page was larger than 1 MB and was cut off]"
            } else {
                "\n… [result truncated]"
            };
            Ok(clamp(text.trim(), MAX_RESULT_BYTES, note))
        })
    }
}
