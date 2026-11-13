//! The index's embedding as its card writes it: a query and a document in
//! the card's templates, the identity of the vectors they make, and the
//! vectors themselves, each checked before the index keeps it.

use contract::models::{Embedding, ModelCard, Priority};
use serde_json::Value;
use sha2::{Digest, Sha256};
use tokio_util::sync::CancellationToken;

use crate::jobs::{self, Wanted};
use crate::openai::Endpoint;
use crate::registry::model_of;

/// One passage as the index embeds it: its document's title, where it has
/// one, and its text.
pub struct Passage<'a> {
    pub title: Option<&'a str>,
    pub text: &'a str,
}

/// Vectors, each of length one, with the identity of the embedding that
/// made them: its card, the card's templates and the length it cuts to.
/// Vectors of two identities are never compared.
pub struct Vectors {
    pub embedding: String,
    pub vectors: Vec<Vec<f32>>,
}

/// The identity of the vectors a card makes.
pub fn identity(card: &ModelCard) -> String {
    let written = serde_json::to_vec(&card.embedding).unwrap_or_default();
    let digest = Sha256::digest(&written);
    let short: String = digest[..8]
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect();
    format!("{}#{short}", card.id)
}

/// A template with its `{title}` and `{text}` filled in one pass, so a
/// title or text that holds a placeholder's name stays as it is.
fn filled(template: &str, title: &str, text: &str) -> String {
    let mut out = String::with_capacity(template.len() + title.len() + text.len());
    let mut rest = template;
    while let Some(at) = rest.find('{') {
        out.push_str(&rest[..at]);
        let tail = &rest[at..];
        if let Some(after) = tail.strip_prefix("{title}") {
            out.push_str(title);
            rest = after;
        } else if let Some(after) = tail.strip_prefix("{text}") {
            out.push_str(text);
            rest = after;
        } else {
            out.push('{');
            rest = &tail[1..];
        }
    }
    out.push_str(rest);
    out
}

/// A search's words as the card writes a query.
pub fn query(embedding: Option<&Embedding>, words: &str) -> String {
    match embedding {
        Some(embedding) => filled(&embedding.query, "", words),
        None => words.to_string(),
    }
}

/// A passage as the card writes a document: with its title, or as an
/// untitled document where it has none.
pub fn document(embedding: Option<&Embedding>, passage: &Passage<'_>) -> String {
    let Some(embedding) = embedding else {
        return passage.text.to_string();
    };
    match passage.title.filter(|title| !title.trim().is_empty()) {
        Some(title) => filled(&embedding.document, title, passage.text),
        None => filled(
            embedding.untitled.as_deref().unwrap_or(&embedding.document),
            "",
            passage.text,
        ),
    }
}

/// The vector of each written text on a card, at the card's length; a
/// vector that is empty, not finite or all zero fails the whole request.
pub async fn vectors(
    card: &ModelCard,
    endpoint: &Endpoint,
    texts: &[String],
    priority: Priority,
    cancel: &CancellationToken,
) -> Result<Vectors, String> {
    let wanted = Wanted {
        dimensions: card.embedding.as_ref().and_then(|e| e.dimensions),
        priority,
    };
    let rows = jobs::vectors(endpoint, model_of(card), texts, wanted, cancel).await?;
    let mut vectors = Vec::with_capacity(rows.len());
    for row in rows {
        let vector: Vec<f32> = row
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_f64)
            .map(|x| x as f32)
            .collect();
        if vector.is_empty()
            || vector.iter().any(|x| !x.is_finite())
            || vector.iter().all(|x| *x == 0.0)
        {
            return Err(format!(
                "{} answered a vector that is not usable",
                card.label
            ));
        }
        vectors.push(vector);
    }
    Ok(Vectors {
        embedding: identity(card),
        vectors,
    })
}
