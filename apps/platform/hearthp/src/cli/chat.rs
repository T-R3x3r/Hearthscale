//! `hearthscale chat <text>`: one completion on the effective chat card,
//! streamed to the terminal, with the Server's load of that card shown
//! while it lasts. Reasoning the model streams is left out; the answer is
//! what prints.

use std::io::Write;
use std::process::ExitCode;

use contract::events::{AttachedHello, PlatformEvent};
use contract::models::{
    CHAT, CatalogModelState, CompletionDelta, EffectiveModel, ModelEvent, ModelsAnswer,
};
use http_body_util::BodyExt;
use hyper::Method;
use models::SseFrames;
use serde_json::json;
use tokio_util::sync::CancellationToken;
use toolkit::js;

use super::Outcome;
use super::attach::{Target, with_daemon};
use super::model::word;

/// A model loading into memory, in the chat's and the CLI's words, with
/// the share done where the Server reports it.
fn loading_words(label: &str, load: Option<f64>) -> String {
    match load {
        None => format!("Loading {label} into memory"),
        Some(load) => format!(
            "Loading {label} into memory, {} %",
            (load * 100.0 + 0.5).floor()
        ),
    }
}

fn write(text: &str) {
    let mut out = std::io::stdout();
    let _ = out.write_all(text.as_bytes());
    let _ = out.flush();
}

pub async fn chat(target: Target, text: String) -> Outcome {
    if js::trim(&text).is_empty() {
        return Err("usage: hearthscale chat <text>".into());
    }
    with_daemon(&target, |client| async move {
        let models: ModelsAnswer = client.call(Method::GET, "/models", None).await?;
        let card = match models.effective.0.get(CHAT) {
            Some(EffectiveModel::Refused { reason, .. }) => return Err(reason.clone()),
            Some(EffectiveModel::Chosen { card, .. }) => card.clone(),
            None => return Err("the daemon names no chat choice".into()),
        };
        let label = models
            .cards
            .iter()
            .find(|c| c.id == card)
            .map_or(card.clone(), |c| c.label.clone());
        let done = CancellationToken::new();
        let hello: AttachedHello = client.call(Method::GET, "/hello", None).await?;
        let mut events = client.events(hello.seq, done.clone()).await;
        let request = json!({ "messages": [{ "role": "user", "content": text }] });
        let mut body = client
            .stream(Method::POST, "/models/complete", Some(&request))
            .await?;
        let mut frames = SseFrames::default();
        let mut loading = false;
        let outcome = loop {
            tokio::select! {
                _ = tokio::signal::ctrl_c() => break Ok(ExitCode::SUCCESS),
                event = events.recv() => {
                    let Some(PlatformEvent::Models(ModelEvent::ModelResidency {
                        model, state, load, waiting, ..
                    })) = event else {
                        continue;
                    };
                    if model != card {
                        continue;
                    }
                    if state == CatalogModelState::Loading {
                        loading = true;
                        let shown = waiting
                            .unwrap_or_else(|| loading_words(&label, load.map(|l| l.0)));
                        write(&format!("\r{shown}"));
                    } else if loading {
                        loading = false;
                        write("\n");
                    }
                }
                frame = body.frame() => {
                    let Some(Ok(frame)) = frame else {
                        break Ok(ExitCode::SUCCESS);
                    };
                    let Ok(chunk) = frame.into_data() else {
                        continue;
                    };
                    let values = frames.feed(&chunk)?;
                    let mut ended = None;
                    for value in values {
                        let delta: CompletionDelta =
                            serde_json::from_value(value).map_err(|e| e.to_string())?;
                        match delta {
                            CompletionDelta::Done { usage, stop, error, .. } => {
                                write("\n");
                                if let Some(error) = error {
                                    ended = Some(Err(error));
                                    break;
                                }
                                if let Some(usage) = usage {
                                    println!(
                                        "({} in, {} out, {})",
                                        usage.input,
                                        usage.output,
                                        word(&stop)
                                    );
                                }
                                ended = Some(Ok(ExitCode::SUCCESS));
                                break;
                            }
                            CompletionDelta::Text {
                                text, reasoning, ..
                            } => {
                                if loading {
                                    loading = false;
                                    write("\n");
                                }
                                if reasoning != Some(true) {
                                    write(&text);
                                }
                            }
                        }
                    }
                    if let Some(ended) = ended {
                        break ended;
                    }
                }
            }
        };
        done.cancel();
        outcome
    })
    .await
}
