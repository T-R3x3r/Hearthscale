//! `hearthscale model role <kind> [card]`: without a card, what the kind
//! runs on and the cards it could name; with one, sets the role.

use std::path::PathBuf;
use std::process::ExitCode;

use contract::app::ModelKind;
use contract::models::{
    EffectiveModel, MODEL_KINDS, ModelSource, ModelsAnswer, UTILITY, model_kind,
};
use hyper::Method;
use serde_json::json;

use super::Outcome;
use super::attach::with_daemon;

/// Every role word, in the order the wire lists them: one per kind, then
/// the utility role.
pub fn role_words() -> Vec<&'static str> {
    MODEL_KINDS
        .iter()
        .map(|kind| kind.as_str())
        .chain([UTILITY])
        .collect()
}

/// What a role runs on outside any app.
fn effective<'a>(models: &'a ModelsAnswer, role: &str) -> &'a EffectiveModel {
    let e = &models.effective;
    match model_kind(role) {
        Some(ModelKind::Chat) => &e.chat,
        Some(ModelKind::Embedding) => &e.embedding,
        Some(ModelKind::Rerank) => &e.rerank,
        Some(ModelKind::Image) => &e.image,
        Some(ModelKind::Music) => &e.music,
        Some(ModelKind::Speech) => &e.speech,
        Some(ModelKind::Transcription) => &e.transcription,
        None => &e.utility,
    }
}

/// What a role runs on outside any app, in words: "automatic (<label>)"
/// for the daemon's own choice, the card's label for a role the person
/// set, or the reason none can run.
pub fn choice_words(models: &ModelsAnswer, role: &str) -> String {
    match effective(models, role) {
        EffectiveModel::Refused { reason, .. } => format!("none, {reason}"),
        EffectiveModel::Chosen { card, source } => {
            let label = models
                .cards
                .iter()
                .find(|c| &c.id == card)
                .map_or(card.as_str(), |c| c.label.as_str());
            if *source == ModelSource::Automatic {
                format!("automatic ({label})")
            } else {
                label.to_string()
            }
        }
    }
}

/// The JSON word a value serializes to.
pub fn word<T: serde::Serialize>(value: &T) -> String {
    match serde_json::to_value(value) {
        Ok(serde_json::Value::String(text)) => text,
        Ok(other) => other.to_string(),
        Err(_) => String::new(),
    }
}

pub async fn role(data_root: PathBuf, kind: String, card: Option<String>) -> Outcome {
    let roles = role_words();
    if !roles.contains(&kind.as_str()) {
        return Err(format!("no role \"{kind}\"; one of {}", roles.join(", ")));
    }
    with_daemon(&data_root, |client, _| async move {
        if let Some(card) = &card {
            client
                .call::<serde_json::Value>(
                    Method::PUT,
                    &format!("/models/roles/{kind}"),
                    Some(&json!({ "card": card })),
                )
                .await?;
        }
        let models: ModelsAnswer = client.call(Method::GET, "/models", None).await?;
        println!("{kind}: {}", choice_words(&models, &kind));
        if card.is_some() {
            return Ok(ExitCode::SUCCESS);
        }
        let wanted = model_kind(&kind).unwrap_or(ModelKind::Chat);
        for row in models.cards.iter().filter(|c| c.kind == wanted) {
            let mut facts = vec![
                word(&row.state),
                match row.context_tokens {
                    Some(tokens) if tokens > 0 => format!("{tokens} tokens"),
                    _ => "no window".into(),
                },
            ];
            if row.tools == Some(true) {
                facts.push("tools".into());
            }
            if row.vision == Some(true) {
                facts.push("vision".into());
            }
            println!("  {} ({}): {}", row.label, row.id, facts.join(", "));
        }
        Ok(ExitCode::SUCCESS)
    })
    .await
}
