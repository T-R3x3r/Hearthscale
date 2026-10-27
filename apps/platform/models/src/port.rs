//! The model registry as the agent harness reaches it: the card a turn
//! runs on, the utility card beside it, the vision model, one streamed
//! completion, and one job a tool waits for.

use contract::app::AgentDefinition;
use contract::harness::CompletionRequest;
use contract::models::{CompletionDelta, JobStatus, ModelCard, Priority};
use ports::models::{
    Card, Described, Finished, Frame, Generated, Generation, Made, ModelFailure, NoCard,
    PromptProgress, VisionTarget,
};
use ports::{CancellationToken, async_trait};
use tokio::sync::mpsc;

use crate::Models;
use crate::registry::Failed;

impl Models {
    /// A chosen chat card as a turn runs on it; a chat card is chosen only
    /// with its window.
    fn card_of(&self, card: ModelCard) -> Result<Card, String> {
        let context_tokens = card.context_tokens.ok_or("it states no context window")?;
        Ok(Card {
            sized: self.registry.sizes_context(&card.provider),
            id: card.id,
            provider: card.provider,
            label: card.label,
            location: card.location,
            context_tokens,
            vision: card.vision == Some(true),
        })
    }
}

#[async_trait]
impl ports::models::Models for Models {
    fn resolve(
        &self,
        app: &str,
        agent: &AgentDefinition,
        session_model: Option<&str>,
    ) -> Result<Card, String> {
        self.card_of(self.registry.resolve(app, agent, session_model)?)
    }

    fn awaits_server(
        &self,
        app: &str,
        agent: &AgentDefinition,
        session_model: Option<&str>,
    ) -> bool {
        self.registry.awaits_server(app, agent, session_model)
    }

    fn utility(&self, chat: Result<Card, String>) -> Result<Card, NoCard> {
        match self.registry.utility_role() {
            None => chat.map_err(|reason| NoCard { card: None, reason }),
            Some(Ok(card)) => self
                .card_of(card)
                .map_err(|reason| NoCard { card: None, reason }),
            Some(Err((card, reason))) => Err(NoCard {
                card: Some(card),
                reason,
            }),
        }
    }

    fn vision(&self, card: &Card) -> Option<VisionTarget> {
        self.registry
            .vision_target(&card.id, &card.provider, card.vision, &card.label)
            .map(|(card, label)| VisionTarget { card, label })
    }

    fn warm(&self, card: &Card, context: Option<u64>) {
        let model = card.id.get(card.provider.len() + 1..).unwrap_or("");
        self.registry.warm(&card.provider, model, context);
    }

    async fn describe(
        &self,
        target: &VisionTarget,
        bytes: &[u8],
        media_type: &str,
        max_tokens: u64,
        signal: &CancellationToken,
    ) -> Result<Described, String> {
        let (text, usage) = self
            .registry
            .describe(&target.card, bytes, media_type, max_tokens, signal)
            .await?;
        Ok(Described { text, usage })
    }

    async fn complete(
        &self,
        card: &Card,
        request: &CompletionRequest,
        signal: &CancellationToken,
        frame: &mut (dyn FnMut(Frame) + Send),
    ) -> Result<Finished, ModelFailure> {
        let request = serde_json::to_value(request).map_err(|e| ModelFailure {
            message: e.to_string(),
            code: None,
            transient: false,
        })?;
        let model = card.id.get(card.provider.len() + 1..).unwrap_or("");
        let (tx, mut rx) = mpsc::channel(64);
        let (read, mut reads) = mpsc::unbounded_channel::<PromptProgress>();
        let progress = move |p: PromptProgress| {
            let _ = read.send(p);
        };
        let completing = self.registry.complete(
            &card.provider,
            model,
            &request,
            signal,
            &tx,
            Some(&progress),
            Priority::Interactive,
        );
        let mut completing = std::pin::pin!(completing);
        let mut finished = None;
        let mut take = |delta: CompletionDelta, frame: &mut (dyn FnMut(Frame) + Send)| match delta {
            CompletionDelta::Text { text, reasoning } => frame(Frame::Text {
                text,
                reasoning: reasoning == Some(true),
            }),
            CompletionDelta::Done {
                tool_calls,
                usage,
                stop,
                ..
            } => {
                finished = Some(Finished {
                    tool_calls: tool_calls.unwrap_or_default(),
                    usage,
                    stop,
                })
            }
        };
        let completed = loop {
            tokio::select! {
                biased;
                Some(p) = reads.recv() => frame(Frame::Progress(p)),
                Some(delta) = rx.recv() => take(delta, frame),
                completed = &mut completing => break completed,
            }
        };
        while let Ok(p) = reads.try_recv() {
            frame(Frame::Progress(p));
        }
        while let Ok(delta) = rx.try_recv() {
            take(delta, frame);
        }
        match completed {
            Err(Failed::Words(message)) => Err(ModelFailure {
                message,
                code: None,
                transient: false,
            }),
            Err(Failed::Model(e)) => Err(ModelFailure {
                message: e.message,
                code: Some(e.code.to_string()),
                transient: e.transient,
            }),
            Ok(()) => finished.ok_or(ModelFailure {
                message: "the stream ended before its end".into(),
                code: None,
                transient: false,
            }),
        }
    }

    async fn generate(
        &self,
        generation: Generation<'_>,
        signal: &CancellationToken,
    ) -> Result<Generated, String> {
        let kind = generation.kind;
        let card = self
            .registry
            .card_for(Some(generation.app), kind.model_kind())?;
        let label = card.label.clone();
        let job = self.jobs.submit(
            kind,
            generation.input,
            card,
            generation.app,
            generation.session,
            Some(generation.call),
            Priority::Interactive,
        );
        let ended = tokio::select! {
            ended = self.jobs.wait(&job.id) => ended,
            () = signal.cancelled() => {
                self.jobs.cancel(&job.id);
                self.jobs.wait(&job.id).await
            }
        }
        .ok_or_else(|| format!("the {} job is gone", kind.model_kind().as_str()))?;
        if ended.status != JobStatus::Completed {
            let status = serde_json::to_value(ended.status)
                .ok()
                .and_then(|v| v.as_str().map(String::from))
                .unwrap_or_default();
            return Err(ended.error.unwrap_or_else(|| {
                format!("the {} job was {status}", kind.model_kind().as_str())
            }));
        }
        let made = ended
            .result
            .unwrap_or_default()
            .into_iter()
            .map(|asset| {
                let stored = self.assets.get(&asset).ok().flatten();
                let media_type = stored
                    .as_ref()
                    .map(|a| a.media_type.clone())
                    .unwrap_or_else(|| "application/octet-stream".into());
                let text = media_type
                    .starts_with("text/")
                    .then(|| std::fs::read_to_string(self.assets.path(&asset)).ok())
                    .flatten();
                Made {
                    media_type,
                    name: stored.and_then(|a| a.references.into_iter().find_map(|r| r.name)),
                    text,
                    asset,
                }
            })
            .collect();
        Ok(Generated { label, made })
    }
}
