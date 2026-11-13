//! What the file index asks of the models: the device's embedding model,
//! the vectors of passages and of queries written in its card's templates,
//! the order the device's rerank model gives passages, the install of both
//! models, and the text of a page's picture as the device's vision model
//! copies it out. Embedding and ranking run only on a Hearthscale Server,
//! this device's or a paired one, so the text of a person's files goes to
//! no other provider.

use contract::models::{EMBEDDING, Embedding, ModelCard, Priority, RERANK};
use ports::CancellationToken;
use serde_json::Value;
use sha2::{Digest, Sha256};

use crate::Models;
use crate::jobs::{self, Wanted};
use crate::openai::Endpoint;
use crate::registry::{Look, model_of};

/// How a vision model is asked to copy out a page.
const PAGE_READER: &str = "You copy out the text of a scanned page. Write every line of text on the page exactly as it is printed, in reading order and in the page's own language. Keep each printed line on a line of its own and a blank line between blocks; write each row of a table on one line with its cells separated by \" | \". Do not describe, summarise, translate or correct anything, and add nothing the page does not show.";

/// The most tokens a vision model writes for one page.
const PAGE_TOKENS: u64 = 4096;

/// The context a page's reading needs: a scanned page's picture takes up to
/// about 4,200 tokens on a vision model that reads it at its own size, and
/// its text up to `PAGE_TOKENS`.
const PAGE_CONTEXT: u64 = 12288;

/// The embedding model the index makes meanings with.
pub struct Embedder {
    /// Names the vectors the model makes: its card, the card's templates
    /// and the length it cuts to. Vectors of one identity compare, vectors
    /// of two do not.
    pub identity: String,
    /// The name the model shows under.
    pub model: String,
    /// The name of the device whose Server runs the model.
    pub server: String,
}

/// One passage as the index embeds it: its header, which names its
/// document and where in it the passage stands, and its text. A card's
/// templates take the header as the document's title.
pub struct Passage<'a> {
    pub header: &'a str,
    pub text: &'a str,
}

/// The vision model that reads pages on this device, by its card, and
/// whether its computer runs it on a graphics device: there a page with no
/// text is read as soon as it is found, elsewhere when it is asked for.
pub struct PageReader {
    pub card: String,
    pub graphics: bool,
}

/// The identity of the vectors a card makes.
fn identity(card: &ModelCard) -> String {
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
fn query(embedding: Option<&Embedding>, words: &str) -> String {
    match embedding {
        Some(embedding) => filled(&embedding.query, "", words),
        None => words.to_string(),
    }
}

/// A passage as the card writes a document: its header as the title, or
/// as an untitled document where the header is empty.
fn document(embedding: Option<&Embedding>, passage: &Passage<'_>) -> String {
    let header = passage.header.trim();
    let Some(embedding) = embedding else {
        return match header {
            "" => passage.text.to_string(),
            header => format!("{header}\n\n{}", passage.text),
        };
    };
    match header {
        "" => filled(
            embedding.untitled.as_deref().unwrap_or(&embedding.document),
            "",
            passage.text,
        ),
        header => filled(&embedding.document, header, passage.text),
    }
}

impl Models {
    /// The card of the device's role of a kind with its endpoint, or why
    /// the index has none: no card serves the role, its provider does not
    /// answer, or it is not on a Hearthscale Server.
    fn index_card(&self, kind: &str) -> Result<(ModelCard, Endpoint), String> {
        let card = self.registry.card_for(None, kind)?;
        self.on_server(card)
    }

    fn on_server(&self, card: ModelCard) -> Result<(ModelCard, Endpoint), String> {
        let endpoint = self
            .registry
            .endpoint_of(&card.provider)
            .ok_or_else(|| format!("no provider \"{}\" answers on this device", card.provider))?;
        if !endpoint.hearthd {
            return Err(format!(
                "{} is not on a Hearthscale Server, and the text of files goes to no other provider",
                card.label
            ));
        }
        Ok((card, endpoint))
    }

    /// The embedding model of the device's role, or why there is none.
    pub fn embedder(&self) -> Result<Embedder, String> {
        let (card, _) = self.index_card(EMBEDDING)?;
        let server = self
            .registry
            .servers()
            .into_iter()
            .find(|server| server.id == card.provider)
            .map(|server| server.name)
            .ok_or_else(|| format!("no Server \"{}\" answers on this device", card.provider))?;
        Ok(Embedder {
            identity: identity(&card),
            model: card.label,
            server,
        })
    }

    /// The ready card that makes the vectors of an identity, or why there
    /// is none: its model no longer answers, or its templates or length
    /// changed since.
    fn identified(&self, wanted: &str) -> Result<(ModelCard, Endpoint), String> {
        let id = wanted.rsplit_once('#').map_or(wanted, |(id, _)| id);
        let card = self.registry.card_named(None, EMBEDDING, Some(id))?;
        if identity(&card) != wanted {
            return Err(format!(
                "{} writes its texts in other templates now",
                card.label
            ));
        }
        self.on_server(card)
    }

    /// The vector of each written text by the card, asked at the priority;
    /// a vector that is empty, not finite or all zero fails the request.
    async fn vectors_of(
        &self,
        card: &ModelCard,
        endpoint: &Endpoint,
        texts: &[String],
        priority: Priority,
        cancel: &CancellationToken,
    ) -> Result<Vec<Vec<f32>>, String> {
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
        Ok(vectors)
    }

    /// The vector of each passage by the embedding model of the identity,
    /// each written as its card writes a document and asked as work no
    /// person waits on; an error when that model no longer answers.
    pub async fn embed_passages(
        &self,
        identity: &str,
        passages: &[Passage<'_>],
        cancel: &CancellationToken,
    ) -> Result<Vec<Vec<f32>>, String> {
        let (card, endpoint) = self.identified(identity)?;
        let texts: Vec<String> = passages
            .iter()
            .map(|passage| document(card.embedding.as_ref(), passage))
            .collect();
        self.vectors_of(&card, &endpoint, &texts, Priority::Batch, cancel)
            .await
    }

    /// The vector of each query by the embedding model of the identity,
    /// each written as its card writes a query.
    pub async fn embed_queries(
        &self,
        identity: &str,
        queries: &[String],
        cancel: &CancellationToken,
    ) -> Result<Vec<Vec<f32>>, String> {
        let (card, endpoint) = self.identified(identity)?;
        let texts: Vec<String> = queries
            .iter()
            .map(|words| query(card.embedding.as_ref(), words))
            .collect();
        self.vectors_of(&card, &endpoint, &texts, Priority::Interactive, cancel)
            .await
    }

    /// The passages in the order the device's rerank model gives them for
    /// the query, each index with its score; none while no rerank model is
    /// ready on a Server whose computer runs models on a graphics device.
    /// An error says why a ready one could not order them.
    pub async fn rerank_passages(
        &self,
        query: &str,
        passages: &[String],
        cancel: &CancellationToken,
    ) -> Result<Option<Vec<(usize, f64)>>, String> {
        let Ok((card, endpoint)) = self.index_card(RERANK) else {
            return Ok(None);
        };
        if !self.registry.on_graphics(&card.id) {
            return Ok(None);
        }
        jobs::ranked(
            &endpoint,
            model_of(&card),
            query,
            passages,
            Priority::Interactive,
            cancel,
        )
        .await
        .map(Some)
    }

    /// Asks a Hearthscale Server to install the embedding model it
    /// recommends, and the rerank model it recommends where its computer
    /// runs models on a graphics device, each where no model of the kind is
    /// set, ready or on its way; answers the cards asked for.
    pub async fn install_index_models(&self) -> Result<Vec<String>, String> {
        let mut asked = Vec::new();
        asked.extend(self.registry.install_recommended(EMBEDDING, false).await?);
        asked.extend(self.registry.install_recommended(RERANK, true).await?);
        Ok(asked)
    }

    /// The vision model that reads pages on this device; none while no
    /// vision model answers.
    pub fn page_reader(&self) -> Option<PageReader> {
        let (card, _) = self.registry.describer()?;
        Some(PageReader {
            graphics: self.registry.on_graphics(&card),
            card,
        })
    }

    /// The text a page's picture shows, as the vision model that reads
    /// pages on this device copies it out at the priority; none while no
    /// vision model answers.
    pub async fn read_page(
        &self,
        image: &[u8],
        media_type: &str,
        priority: Priority,
        cancel: &CancellationToken,
    ) -> Result<Option<String>, String> {
        let Some(reader) = self.page_reader() else {
            return Ok(None);
        };
        let look = Look {
            system: PAGE_READER,
            ask: "Copy out the text of this page.",
            max_tokens: PAGE_TOKENS,
            context: Some(PAGE_CONTEXT),
            priority,
        };
        self.registry
            .look(&reader.card, image, media_type, look, cancel)
            .await
            .map(|(text, _)| Some(text))
    }
}
