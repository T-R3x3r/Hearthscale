//! The isolates the agent's `exec` programs run in: each program in one
//! of its own in the worker, with only the tool names and the `args` it
//! was given. An isolate that ends before the program said it ended, past
//! its heap cap or with the worker, fails the program in those words.

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use ports::async_trait;
use ports::cells::{Cell, CellEvent, CellHandler, CellRequest, Cells};
use serde_json::Value;

use crate::wire::{Kind, Open};
use crate::worker::{Isolate, Worker};

pub struct Programs {
    pub worker: Arc<Worker>,
}

struct Running {
    isolate: Isolate,
    ended: Arc<AtomicBool>,
}

impl Cell for Running {
    fn stop(&self) {
        self.ended.store(true, Ordering::SeqCst);
        self.isolate.close("the program was stopped");
    }
}

fn text_of(data: &Value, key: &str) -> String {
    data.get(key)
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string()
}

#[async_trait]
impl Cells for Programs {
    async fn start(
        &self,
        code: &str,
        args: Value,
        tools: Vec<String>,
        handler: Arc<dyn CellHandler>,
    ) -> Result<Box<dyn Cell>, String> {
        let ended = Arc::new(AtomicBool::new(false));
        let asks = handler.clone();
        let tells = handler.clone();
        let said = ended.clone();
        let isolate = self
            .worker
            .open(
                "program",
                Open {
                    kind: Kind::Program,
                    source: code.to_string(),
                    tools,
                    args,
                },
                Arc::new(move |method, params, _call| {
                    let key = || text_of(&params, "key");
                    let request = match method.as_str() {
                        "call" => CellRequest::Call {
                            name: text_of(&params, "name"),
                            input: params.get("input").cloned().unwrap_or(Value::Null),
                        },
                        "store" => CellRequest::Store {
                            key: key(),
                            value: params.get("value").cloned().unwrap_or(Value::Null),
                        },
                        "load" => CellRequest::Load { key: key() },
                        other => {
                            let words = format!("no method {other}");
                            return Box::pin(async move { Err(words) });
                        }
                    };
                    asks.request(request)
                }),
                Some(Arc::new(move |name, data| match name.as_str() {
                    "text" => tells.told(CellEvent::Text(text_of(&data, "text"))),
                    "picture" => tells.told(CellEvent::Picture(text_of(&data, "asset"))),
                    "end" => {
                        said.store(true, Ordering::SeqCst);
                        let failed = (data.get("outcome").and_then(Value::as_str)
                            == Some("failed"))
                        .then(|| text_of(&data, "error"));
                        tells.told(CellEvent::Ended { failed });
                    }
                    _ => {}
                })),
            )
            .await?;
        let watched = isolate.clone();
        let said = ended.clone();
        tokio::spawn(async move {
            let why = watched.ended().await;
            if !said.load(Ordering::SeqCst) {
                handler.told(CellEvent::Ended { failed: Some(why) });
            }
        });
        Ok(Box::new(Running { isolate, ended }))
    }
}
