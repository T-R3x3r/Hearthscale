//! `hearthscale model role <kind> [card]`: without a card, what the kind
//! runs on and the cards it could name; with one, sets the role.

use std::process::ExitCode;

use contract::app::ModelKind;
use contract::models::{CHAT, EffectiveModel, ModelSource, ModelsAnswer, UTILITY};
use hyper::Method;
use serde_json::json;

use super::Outcome;
use super::attach::{Target, with_daemon};

/// What a role runs on outside any app, in words: "recommended (<label>)"
/// for a card no one chose, the card's label for a role the person
/// set, the reason none can run, or that no card answers as a kind the
/// daemon names no choice of.
pub fn choice_words(models: &ModelsAnswer, role: &str) -> String {
    match models.effective.0.get(role) {
        None => format!("none, no model answers as {role}"),
        Some(EffectiveModel::Refused { reason, .. }) => format!("none, {reason}"),
        Some(EffectiveModel::Chosen { card, source }) => {
            let label = models
                .cards
                .iter()
                .find(|c| &c.id == card)
                .map_or(card.as_str(), |c| c.label.as_str());
            if *source == ModelSource::Recommended {
                format!("recommended ({label})")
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

pub async fn role(target: Target, kind: String, card: Option<String>) -> Outcome {
    if kind != UTILITY && ModelKind::parse(&kind).is_none() {
        return Err(format!(
            "no role \"{kind}\"; a role is {UTILITY} or a kind word, such as {CHAT}"
        ));
    }
    with_daemon(&target, |client| async move {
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
        let wanted = if kind == UTILITY { CHAT } else { kind.as_str() };
        for row in models.cards.iter().filter(|c| c.kind == *wanted) {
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
