//! Whose artwork a model wears: its own publisher's, or the parent's
//! where the Hub declares the repository a repackaging of that parent
//! under the same name. Resolved lineage is cached on disk for a day.

use std::collections::{BTreeMap, BTreeSet};
use std::sync::{Mutex, OnceLock};

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::contract::{ControlEvent, ModelIdentity};

#[derive(Clone, Deserialize, Serialize)]
struct Cached {
    identity: ModelIdentity,
    checked_at: u64,
}

fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

/// A Hub user, organisation or repository name: one safe path segment of
/// ASCII letters, digits, `-`, `_` and `.`.
pub(crate) fn valid_name(part: &str) -> bool {
    crate::library::safe_segment(part)
        && part
            .bytes()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, b'-' | b'_' | b'.'))
}

fn valid_repo(repo: &str) -> bool {
    repo.split('/').count() == 2 && repo.split('/').all(valid_name)
}

fn cache() -> &'static Mutex<BTreeMap<String, Cached>> {
    static CACHE: OnceLock<Mutex<BTreeMap<String, Cached>>> = OnceLock::new();
    CACHE.get_or_init(|| {
        let path = crate::paths::data_dir().join("model-identities.json");
        let read = || -> Result<BTreeMap<String, Cached>> {
            let text = match std::fs::read(path) {
                Ok(text) => text,
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                    return Ok(BTreeMap::new())
                }
                Err(error) => return Err(error.into()),
            };
            let rows: BTreeMap<String, Cached> = serde_json::from_slice(&text)?;
            anyhow::ensure!(
                rows.iter().all(|(repo, row)| valid_repo(repo)
                    && row.identity.repository.as_deref().is_some_and(valid_repo)),
                "Invalid cached model identity"
            );
            Ok(rows)
        };
        Mutex::new(match read() {
            Ok(rows) => rows,
            Err(error) => {
                tracing::warn!("Reading publisher identity cache: {error:#}");
                BTreeMap::new()
            }
        })
    })
}

fn fresh(repo: &str) -> Option<ModelIdentity> {
    cache()
        .lock()
        .unwrap()
        .get(repo)
        .filter(|row| now().saturating_sub(row.checked_at) < 86400)
        .map(|row| row.identity.clone())
}

pub fn hub(repo: &str) -> ModelIdentity {
    cache()
        .lock()
        .unwrap()
        .get(repo)
        .map(|row| row.identity.clone())
        .unwrap_or_else(|| own(repo))
}

fn own(repo: &str) -> ModelIdentity {
    ModelIdentity {
        publisher: repo.split('/').next().unwrap_or_default().into(),
        repository: Some(repo.into()),
    }
}

pub fn for_model(model: &crate::library::ModelRecord) -> ModelIdentity {
    if let Some(identity) = &model.identity {
        identity.clone()
    } else if model.source.kind == "huggingface" {
        hub(&model.source.repo)
    } else {
        ModelIdentity {
            publisher: model.publisher.clone(),
            repository: None,
        }
    }
}

pub fn persist() {
    let mut rows = cache().lock().unwrap();
    if rows.len() > 2048 {
        let mut oldest: Vec<_> = rows
            .iter()
            .map(|(key, row)| (row.checked_at, key.clone()))
            .collect();
        oldest.sort();
        for (_, key) in oldest.into_iter().take(rows.len() - 2048) {
            rows.remove(&key);
        }
    }
    let path = crate::paths::data_dir().join("model-identities.json");
    let temporary = path.with_extension("tmp");
    let write = || -> Result<()> {
        std::fs::write(&temporary, serde_json::to_vec(&*rows)?)?;
        std::fs::rename(&temporary, &path)?;
        Ok(())
    };
    if let Err(error) = write() {
        tracing::warn!("Saving publisher identities: {error:#}");
    }
}

fn parent(repo: &str, tags: &[String], card: &Value) -> Option<String> {
    let mut bases: BTreeSet<String> = tags
        .iter()
        .filter_map(|tag| tag.strip_prefix("base_model:"))
        .filter(|repo| valid_repo(repo))
        .map(str::to_owned)
        .collect();
    if let Some(base) = card["base_model"].as_str().filter(|repo| valid_repo(repo)) {
        bases.insert(base.into());
    }
    if let Some(values) = card["base_model"].as_array() {
        bases.extend(
            values
                .iter()
                .filter_map(Value::as_str)
                .filter(|repo| valid_repo(repo))
                .map(str::to_owned),
        );
    }
    if bases.len() != 1 {
        return None;
    }
    let base = bases.into_iter().next()?;
    let relation = |kind: &str| {
        card["base_model_relation"].as_str() == Some(kind)
            || tags
                .iter()
                .any(|tag| tag.eq_ignore_ascii_case(&format!("base_model:{kind}:{base}")))
    };
    if relation("finetune") || relation("merge") {
        return None;
    }
    if relation("adapter") {
        return Some(base);
    }
    let compact = |value: &str| {
        value
            .to_lowercase()
            .split(|ch: char| !ch.is_ascii_alphanumeric())
            .filter(|part| {
                !matches!(
                    *part,
                    "gguf" | "mlx" | "awq" | "gptq" | "exl2" | "safetensors" | "onnx"
                )
            })
            .collect::<String>()
    };
    let name = compact(repo.split('/').nth(1)?);
    let base_name = compact(base.split('/').nth(1)?);
    // A quantized repository with a distinct model name retains its publisher.
    if relation("quantized") && !base_name.is_empty() && name.contains(&base_name) {
        Some(base)
    } else {
        None
    }
}

pub async fn resolve(
    http: &reqwest::Client,
    reach: crate::huggingface::Reach,
    repo: &str,
    seed: Option<(&[String], &Value)>,
) -> Result<ModelIdentity> {
    anyhow::ensure!(valid_repo(repo), "Invalid model identity repository");
    if let Some(identity) = fresh(repo) {
        return Ok(identity);
    }
    let mut current = repo.to_owned();
    let mut visited = BTreeSet::new();
    let mut seed = seed;
    let identity = loop {
        anyhow::ensure!(
            visited.len() < 8 && visited.insert(current.clone()),
            "Model artwork lineage contains a cycle or is too deep"
        );
        if let Some(identity) = fresh(&current) {
            break identity;
        }
        let next = if let Some((tags, card)) = seed.take() {
            parent(&current, tags, card)
        } else {
            let metadata = crate::huggingface::identity_metadata(http, reach, &current).await?;
            let tags: Vec<String> = metadata["tags"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
                .map(str::to_owned)
                .collect();
            parent(&current, &tags, &metadata["cardData"])
        };
        match next {
            Some(next) => current = next,
            None => break own(&current),
        }
    };
    let mut rows = cache().lock().unwrap();
    for repo in visited {
        rows.insert(
            repo,
            Cached {
                identity: identity.clone(),
                checked_at: now(),
            },
        );
    }
    Ok(identity)
}

pub async fn refresh_models(state: crate::state::SharedState) {
    let repos: BTreeSet<_> = state
        .models()
        .into_iter()
        .filter(|model| model.source.kind == "huggingface")
        .map(|model| model.source.repo)
        .filter(|repo| fresh(repo).is_none())
        .collect();
    let repos: Vec<_> = repos.into_iter().collect();
    for batch in repos.chunks(4) {
        let answers = futures_util::future::join_all(
            batch
                .iter()
                .map(|repo| resolve(&state.http, crate::huggingface::Reach::Person, repo, None)),
        )
        .await;
        for answer in answers {
            if let Err(error) = answer.context("Refreshing model publisher") {
                tracing::debug!("{error:#}");
            }
        }
        state.events.control(ControlEvent::CatalogChanged);
    }
    persist();
}
