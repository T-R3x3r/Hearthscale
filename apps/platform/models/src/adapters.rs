//! The runtimes a person brings and the endpoints they key: what each
//! publishes about its models becomes cards, and nothing is invented for
//! it. Ollama and LM Studio are found where their own settings say they
//! serve, with a short deadline and no scan: any HTTP answer means the
//! server runs, a refused connection means it does not, and their install
//! says whether they are on this computer at all. An OpenAI-compatible
//! endpoint lists ids and nothing else, so its window and capabilities are
//! what the person entered on the record.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

use contract::app::ModelKind;
use contract::models::{CHAT, CardState, CompletionOption, EMBEDDING, ModelCard, ProviderKind};
use contract::session::ModelLocation;
use indexmap::IndexMap;
use serde_json::{Value, json};
use url::Url;

use crate::openai::{Call, Endpoint, ModelError, body_json, refusal_of, send};
use net::http::{Answer, Http, request, within};

/// How long a well-known port has to answer before the runtime behind it
/// counts as absent.
const DISCOVERY_DEADLINE: Duration = Duration::from_millis(500);

/// How long a provider has to answer its model list, and a Server its
/// greeting, before the row reads as unreachable.
pub(crate) const REACH_DEADLINE: Duration = Duration::from_secs(5);

/// What an LM Studio too old for the catalogue route is told.
const LMSTUDIO_OLD: &str = "This LM Studio is older than 0.4.0. Update it, or add it by hand as an OpenAI-compatible provider.";

/// What a runtime that answered 401 is told, since the key field beside the
/// row is the remedy.
const REQUIRE_AUTH: &str = "LM Studio's Require Authentication is on. Paste the token from LM Studio's own settings on this row.";

/// The port Ollama serves on until `OLLAMA_HOST` names another.
pub const OLLAMA_PORT: u16 = 11434;

/// The port LM Studio serves on until its settings name another.
pub const LM_STUDIO_PORT: u16 = 1234;

/// The record fields an adapter reads.
pub struct RecordFacts<'a> {
    pub id: &'a str,
    pub kind: ProviderKind,
    pub context_tokens: Option<u64>,
    pub tools: Option<bool>,
    pub vision: Option<bool>,
}

fn home() -> PathBuf {
    std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" })
        .map(PathBuf::from)
        .unwrap_or_default()
}

/// Where this machine's Ollama listens: the variable Ollama itself binds
/// by, where the person set one, else Ollama's own port.
fn ollama_host() -> String {
    let stated = std::env::var("OLLAMA_HOST").unwrap_or_default();
    let stated = stated.trim();
    if stated.is_empty() {
        return format!("http://127.0.0.1:{OLLAMA_PORT}");
    }
    if stated.starts_with("http://") || stated.starts_with("https://") {
        stated.strip_suffix('/').unwrap_or(stated).to_string()
    } else {
        format!("http://{stated}")
    }
}

/// Ollama's install: its own folder on Windows, its program on the `PATH`
/// elsewhere.
fn ollama_installed() -> bool {
    if cfg!(windows) {
        let local = std::env::var_os("LOCALAPPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(|| home().join("AppData").join("Local"));
        return local
            .join("Programs")
            .join("Ollama")
            .join("ollama.exe")
            .exists();
    }
    let path = std::env::var_os("PATH").unwrap_or_default();
    std::env::split_paths(&path)
        .filter(|folder| !folder.as_os_str().is_empty())
        .any(|folder| executable(&folder.join("ollama")))
}

#[cfg(unix)]
fn executable(path: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    std::fs::metadata(path).is_ok_and(|m| m.permissions().mode() & 0o111 != 0)
}

#[cfg(not(unix))]
fn executable(path: &Path) -> bool {
    path.exists()
}

/// LM Studio's home: the folder its pointer file names, else its default.
fn lm_studio_home() -> PathBuf {
    let pointer =
        std::fs::read_to_string(home().join(".lmstudio-home-pointer")).unwrap_or_default();
    match pointer.trim() {
        "" => home().join(".lmstudio"),
        stated => PathBuf::from(stated),
    }
}

/// Where LM Studio's server listens, as its own server settings say. A
/// server bound to every interface is reached on loopback.
fn lm_studio_host() -> String {
    let file = lm_studio_home()
        .join(".internal")
        .join("http-server-config.json");
    let config: Value = std::fs::read_to_string(file)
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or(Value::Null);
    let stated = config
        .get("networkInterface")
        .and_then(Value::as_str)
        .unwrap_or("");
    let host = match stated {
        "" | "0.0.0.0" | "::" => "127.0.0.1",
        other => other,
    };
    let port = config
        .get("port")
        .and_then(Value::as_f64)
        .map_or_else(|| LM_STUDIO_PORT.to_string(), |p| p.to_string());
    if host.contains(':') {
        format!("http://[{host}]:{port}")
    } else {
        format!("http://{host}:{port}")
    }
}

/// A runtime a person installs themselves and Hearthscale never starts.
pub struct Runtime {
    pub id: &'static str,
    pub kind: ProviderKind,
    pub label: &'static str,
    /// Where its server listens, from the runtime's own settings.
    pub base_url: fn() -> String,
    pub probe: &'static str,
    /// Whether it is on this computer, running or not.
    pub installed: fn() -> bool,
    /// What its row says while it is installed and its server does not run.
    pub stopped: &'static str,
}

/// The runtimes looked for at every discovery.
pub const RUNTIMES: [Runtime; 2] = [
    Runtime {
        id: "ollama",
        kind: ProviderKind::Ollama,
        label: "Ollama",
        base_url: ollama_host,
        probe: "/api/version",
        installed: ollama_installed,
        stopped: "Ollama is installed, and it is not running. Open Ollama to use its models here.",
    },
    Runtime {
        id: "lmstudio",
        kind: ProviderKind::Lmstudio,
        label: "LM Studio",
        base_url: lm_studio_host,
        probe: "/api/v1/models",
        installed: || lm_studio_home().exists(),
        stopped: "LM Studio is installed. Its server is not running: start it in LM Studio's Developer tab.",
    },
];

/// Whether anything is behind a URL: any answer means the software is
/// there, a refused connection means nothing is listening.
pub async fn answers(http: &Http, url: &str) -> bool {
    let deadline = tokio::time::Instant::now() + DISCOVERY_DEADLINE;
    let asked = request(http, hyper::Method::GET, url, &[], None);
    matches!(within(Some(deadline), None, asked).await, Ok(Ok(_)))
}

/// Where a record's bytes go, read from the host its base URL names:
/// loopback is `local`, a private or link-local address, a `.local` name
/// and a single-label host are `lan`, every other host is `cloud`.
pub fn place(base_url: &str) -> ModelLocation {
    let Ok(url) = Url::parse(base_url) else {
        return ModelLocation::Cloud;
    };
    let host = url
        .host_str()
        .unwrap_or("")
        .trim_start_matches('[')
        .trim_end_matches(']')
        .to_lowercase();
    let mapped_loopback = host.strip_prefix("::ffff:7f").is_some_and(|rest| {
        rest.len() > 2
            && rest[..2].bytes().all(|b| b.is_ascii_hexdigit())
            && rest.as_bytes()[2] == b':'
    });
    if host == "localhost" || host == "::1" || host.starts_with("127.") || mapped_loopback {
        return ModelLocation::Local;
    }
    if host.contains(':') {
        let private = ["fc", "fd", "fe8", "fe9", "fea", "feb"]
            .iter()
            .any(|prefix| host.starts_with(prefix));
        return if private {
            ModelLocation::Lan
        } else {
            ModelLocation::Cloud
        };
    }
    let octets: Vec<&str> = host.split('.').collect();
    let dotted = octets.len() == 4
        && octets
            .iter()
            .all(|o| !o.is_empty() && o.bytes().all(|b| b.is_ascii_digit()));
    let second = octets.get(1).and_then(|o| o.parse::<u32>().ok());
    let private = host.starts_with("10.")
        || host.starts_with("192.168.")
        || host.starts_with("169.254.")
        || (host.starts_with("172.")
            && octets.len() > 2
            && octets[1].len() == 2
            && second.is_some_and(|n| (16..=31).contains(&n)));
    if private {
        return ModelLocation::Lan;
    }
    if dotted {
        return ModelLocation::Cloud;
    }
    if host.ends_with(".local") || !host.contains('.') {
        ModelLocation::Lan
    } else {
        ModelLocation::Cloud
    }
}

/// What `POST /api/show` said about a model, by its digest: the call costs
/// a round trip per model, and a digest names the content it answers
/// about, so an answer is held for the life of the daemon.
pub type Shown = Mutex<HashMap<String, Vec<String>>>;

/// Every card one record serves, from the catalogue its kind publishes. A
/// refusal carries the provider's own words and a code that decides the
/// row it leaves; a body that is not the catalogue fails in words.
pub async fn cards_from(
    record: &RecordFacts<'_>,
    location: ModelLocation,
    endpoint: &Endpoint,
    shown: &Shown,
) -> Result<Vec<ModelCard>, Failure> {
    match record.kind {
        ProviderKind::OpenaiCompatible => {
            let body = catalogue(endpoint, Call::get("/models"), record).await?;
            Ok(openai_cards(record, location, &body))
        }
        ProviderKind::Ollama => ollama_cards(record, location, endpoint, shown).await,
        ProviderKind::Lmstudio => {
            let body = catalogue(endpoint, Call::get("/api/v1/models"), record).await?;
            Ok(lm_studio_cards(record, location, &body))
        }
        ProviderKind::Hearthd => Err(Failure::Model(ModelError::new(
            "engine_failed",
            "a Server publishes its catalogue on its own stream",
            record.id,
        ))),
    }
}

/// Why a catalogue read failed: a refusal or a transport failure the
/// provider caused, or a body that does not read.
pub enum Failure {
    Model(ModelError),
    Other(String),
}

async fn catalogue(
    endpoint: &Endpoint,
    call: Call<'_>,
    record: &RecordFacts<'_>,
) -> Result<Value, Failure> {
    let res = send(endpoint, call.deadline(REACH_DEADLINE))
        .await
        .map_err(Failure::Model)?;
    if !res.ok() {
        return Err(Failure::Model(catalogue_refusal(res, record).await));
    }
    body_json(res, None).await.map_err(Failure::Other)
}

/// A catalogue read's refusal, with LM Studio's own remedies.
async fn catalogue_refusal(res: Answer, record: &RecordFacts<'_>) -> ModelError {
    if res.status == 404 && record.kind == ProviderKind::Lmstudio {
        return ModelError::new("engine_failed", LMSTUDIO_OLD, record.id);
    }
    let refusal = refusal_of(res, record.id).await;
    if refusal.code == "upstream_auth" && record.kind == ProviderKind::Lmstudio {
        return ModelError::new("upstream_auth", REQUIRE_AUTH, record.id);
    }
    refusal
}

/// The completion options a chat card of a kind of provider takes: what a
/// Server hands its llama.cpp engine; and what the OpenAI-compatible chat
/// route of Ollama, of LM Studio and of OpenAI's API documents.
pub(crate) fn options_of(kind: ProviderKind) -> Vec<CompletionOption> {
    use CompletionOption::{Grammar, Logprobs, MinP, Seed, Stop, TopK, TopLogprobs};
    match kind {
        ProviderKind::Hearthd => vec![Logprobs, TopLogprobs, TopK, MinP, Grammar, Stop, Seed],
        ProviderKind::Ollama | ProviderKind::OpenaiCompatible => {
            vec![Logprobs, TopLogprobs, Stop, Seed]
        }
        ProviderKind::Lmstudio => vec![TopK, Stop, Seed],
    }
}

fn card(
    record: &RecordFacts<'_>,
    location: ModelLocation,
    model: &str,
    label: &str,
    kind: &'static str,
) -> ModelCard {
    ModelCard {
        id: format!("{}/{model}", record.id),
        kind: ModelKind::named(kind),
        provider: record.id.to_string(),
        label: label.to_string(),
        context_tokens: None,
        params: None,
        size_bytes: None,
        tasks: None,
        speech: None,
        vision: None,
        tools: None,
        reasoning: None,
        reasoning_levels: None,
        reasoning_level: None,
        jobs: (kind == EMBEDDING)
            .then(|| IndexMap::from([(EMBEDDING.to_string(), crate::jobs::embedding_spec())])),
        options: (kind == CHAT).then(|| options_of(record.kind)),
        location,
        state: CardState::Ready,
        identity: None,
        reason: None,
        memory: None,
        progress: None,
        fits: None,
        triggers: None,
        limiting_license: None,
        embedding: None,
    }
}

/// `GET /v1/models` reports a list of ids and nothing else, so the window
/// and the two capabilities are what the record states.
fn openai_cards(record: &RecordFacts<'_>, location: ModelLocation, body: &Value) -> Vec<ModelCard> {
    let rows = body.get("data").and_then(Value::as_array);
    rows.into_iter()
        .flatten()
        .filter_map(|row| {
            row.get("id")
                .and_then(Value::as_str)
                .filter(|id| !id.is_empty())
        })
        .map(|id| ModelCard {
            context_tokens: record.context_tokens.filter(|n| *n != 0),
            tools: Some(record.tools.unwrap_or(false)),
            vision: Some(record.vision.unwrap_or(false)),
            ..card(record, location, id, id, CHAT)
        })
        .collect()
}

/// Ollama states a model's capabilities on a call of its own and its
/// rounded parameter count on the library listing. It reports no window,
/// so a card's window is the number the person entered on the record.
async fn ollama_cards(
    record: &RecordFacts<'_>,
    location: ModelLocation,
    endpoint: &Endpoint,
    shown: &Shown,
) -> Result<Vec<ModelCard>, Failure> {
    let tags = catalogue(endpoint, Call::get("/api/tags"), record).await?;
    let mut out = Vec::new();
    for row in tags
        .get("models")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
    {
        let (Some(name), Some(digest)) = (
            row.get("name").and_then(Value::as_str),
            row.get("digest").and_then(Value::as_str),
        ) else {
            continue;
        };
        let known = shown
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(digest)
            .cloned();
        let capabilities = match known {
            Some(capabilities) => capabilities,
            None => {
                let capabilities = ollama_show(endpoint, record, name).await?;
                shown
                    .lock()
                    .unwrap_or_else(|e| e.into_inner())
                    .insert(digest.to_string(), capabilities.clone());
                capabilities
            }
        };
        let has = |what: &str| capabilities.iter().any(|c| c == what);
        let kind = if has("embedding") { EMBEDDING } else { CHAT };
        out.push(ModelCard {
            context_tokens: record.context_tokens.filter(|n| *n != 0),
            tools: Some(has("tools")),
            vision: Some(has("vision")),
            params: parse_params(row.get("details").and_then(|d| d.get("parameter_size"))),
            ..card(record, location, name, name, kind)
        });
    }
    Ok(out)
}

async fn ollama_show(
    endpoint: &Endpoint,
    record: &RecordFacts<'_>,
    model: &str,
) -> Result<Vec<String>, Failure> {
    let body = json!({ "model": model });
    let res = send(
        endpoint,
        Call::post("/api/show", Some(&body)).deadline(REACH_DEADLINE),
    )
    .await
    .map_err(Failure::Model)?;
    if !res.ok() {
        return Err(Failure::Model(catalogue_refusal(res, record).await));
    }
    let body = body_json(res, None).await.map_err(Failure::Other)?;
    Ok(body
        .get("capabilities")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .map(String::from)
        .collect())
}

/// LM Studio reports its whole library and what is loaded in one document.
/// A loaded instance's `context_length` is what was allocated and is the
/// window; an unloaded model's maximum is what the weights support and
/// never a budget, so its window is the record's.
fn lm_studio_cards(
    record: &RecordFacts<'_>,
    location: ModelLocation,
    body: &Value,
) -> Vec<ModelCard> {
    let mut out = Vec::new();
    for row in body
        .get("models")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
    {
        let Some(key) = row
            .get("key")
            .and_then(Value::as_str)
            .filter(|k| !k.is_empty())
        else {
            continue;
        };
        let kind = match row.get("type").and_then(Value::as_str) {
            Some("llm") => CHAT,
            Some("embedding") => EMBEDDING,
            _ => continue,
        };
        let loaded = row
            .get("loaded_instances")
            .and_then(|i| i.get(0))
            .and_then(|i| i.get("config"))
            .and_then(|c| c.get("context_length"))
            .and_then(Value::as_f64);
        let window = match loaded {
            Some(loaded) => Some(loaded as u64),
            None => record.context_tokens,
        };
        let label = row
            .get("display_name")
            .and_then(Value::as_str)
            .unwrap_or(key);
        let capabilities = row.get("capabilities");
        let flag = |name: &str| capabilities.and_then(|c| c.get(name)) == Some(&Value::Bool(true));
        out.push(ModelCard {
            context_tokens: window.filter(|n| *n != 0),
            tools: Some(flag("trained_for_tool_use")),
            vision: Some(flag("vision")),
            params: parse_params(row.get("params_string")),
            ..card(record, location, key, label, kind)
        });
    }
    out
}

/// A rounded parameter string as a raw count: `"3.2B"` is 3.2 billion, and
/// a mixture's `"26B-A4B"` is its total, the count before the dash.
fn parse_params(stated: Option<&Value>) -> Option<u64> {
    let stated = stated?.as_str()?.trim();
    let digits = stated
        .find(|c: char| !(c.is_ascii_digit() || c == '.'))
        .unwrap_or(stated.len());
    let size = &stated[..digits];
    if size.is_empty()
        || size.starts_with('.')
        || size.ends_with('.')
        || size.matches('.').count() > 1
    {
        return None;
    }
    let unit = stated[digits..].trim_start().chars().next()?;
    let scale = match unit.to_ascii_lowercase() {
        'k' => 1e3,
        'm' => 1e6,
        'b' => 1e9,
        _ => return None,
    };
    let size: f64 = size.parse().ok()?;
    Some((size * scale).round() as u64)
}
