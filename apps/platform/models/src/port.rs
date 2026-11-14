//! The model registry as the agent harness reaches it: the card a turn
//! runs on, the utility card beside it, the vision model, one streamed
//! completion, and one job a tool waits for.

use contract::app::AgentDefinition;
use contract::harness::CompletionRequest;
use contract::models::{
    CHAT, CardState, CompletionDelta, EffectiveModel, JobStatus, ModelCard, Priority,
};
use ports::models::{
    Card, Described, Finished, Frame, Generated, Generation, JobCard, Made, ModelFailure, NoCard,
    PromptProgress, VisionTarget,
};
use ports::{CancellationToken, async_trait};
use tokio::sync::mpsc;

use crate::registry::{Failed, Look};
use crate::{JobOrder, JobRefusal, Models};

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
            params: card.params,
            vision: card.vision == Some(true),
            reasoning: card.reasoning == Some(true),
            reasoning_levels: card.reasoning_levels.unwrap_or_default(),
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

    fn window(&self, card: &Card) -> Option<u64> {
        self.registry.window_of(&card.id)
    }

    async fn count(&self, card: &Card, text: &str) -> Option<u64> {
        let model = card.id.get(card.provider.len() + 1..).unwrap_or("");
        self.registry.count(&card.provider, model, text).await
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
            .look(
                &target.card,
                bytes,
                media_type,
                Look::description(max_tokens),
                signal,
            )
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
            overflow: None,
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
        let mut done = None;
        let mut take = |delta: CompletionDelta, frame: &mut (dyn FnMut(Frame) + Send)| match delta {
            CompletionDelta::Text {
                text, reasoning, ..
            } => frame(Frame::Text {
                text,
                reasoning: reasoning == Some(true),
            }),
            CompletionDelta::Done {
                tool_calls,
                usage,
                stop,
                ..
            } => done = Some((tool_calls.unwrap_or_default(), usage, stop)),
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
                overflow: None,
            }),
            Err(Failed::Model(e)) => Err(ModelFailure {
                message: e.message,
                code: Some(e.code.to_string()),
                transient: e.transient,
                overflow: e.overflow,
            }),
            Ok(first_token) => done
                .map(|(tool_calls, usage, stop)| Finished {
                    tool_calls,
                    usage,
                    stop,
                    first_token,
                })
                .ok_or(ModelFailure {
                    message: "the stream ended before its end".into(),
                    code: None,
                    transient: false,
                    overflow: None,
                }),
        }
    }

    fn job_cards(&self, app: &str) -> Vec<JobCard> {
        let Ok(list) = self.list(app, None, None, CardState::Ready) else {
            return Vec::new();
        };
        list.cards
            .iter()
            .filter(|card| card.kind != *CHAT)
            .filter_map(|card| {
                let spec = card.jobs.as_ref()?.get(card.kind.as_str())?;
                let chosen = matches!(
                    list.chosen.get(card.kind.as_str()),
                    Some(EffectiveModel::Chosen { card: id, .. }) if *id == card.id
                );
                Some(JobCard {
                    id: card.id.clone(),
                    kind: card.kind.clone(),
                    input: spec.input.clone(),
                    chosen,
                })
            })
            .collect()
    }

    async fn generate(
        &self,
        generation: Generation<'_>,
        signal: &CancellationToken,
    ) -> Result<Generated, String> {
        let kind = generation.kind.as_str().to_string();
        let job = self
            .submit_job(JobOrder {
                kind: generation.kind,
                input: generation.input,
                model: generation.model,
                save: None,
                app: generation.app,
                session: generation.session,
                call: Some(generation.call),
                priority: Priority::Interactive,
            })
            .map_err(JobRefusal::words)?;
        let label = self.registry.name_of(&job.model);
        let ended = tokio::select! {
            ended = self.jobs.wait(&job.id) => ended,
            () = signal.cancelled() => {
                self.jobs.cancel(&job.id);
                self.jobs.wait(&job.id).await
            }
        }
        .ok_or_else(|| format!("the {kind} job is gone"))?;
        if ended.status != JobStatus::Completed {
            let status = serde_json::to_value(ended.status)
                .ok()
                .and_then(|v| v.as_str().map(String::from))
                .unwrap_or_default();
            return Err(ended
                .error
                .unwrap_or_else(|| format!("the {kind} job was {status}")));
        }
        let data = ended.data;
        let made = ended
            .outputs
            .unwrap_or_default()
            .into_iter()
            .filter_map(|output| {
                let asset = output.asset?;
                let text = output
                    .media_type
                    .starts_with("text/")
                    .then(|| std::fs::read_to_string(self.assets.path(&asset)).ok())
                    .flatten();
                Some(Made {
                    media_type: output.media_type,
                    name: Some(output.name),
                    text,
                    asset,
                })
            })
            .collect();
        Ok(Generated { label, made, data })
    }
}
