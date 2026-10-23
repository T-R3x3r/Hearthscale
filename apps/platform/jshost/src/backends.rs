//! The backends as the apps module reaches them: the mounts, the backend
//! that runs now, and the reader calls; and as the sensors reach them:
//! the events of a capture or a watch, and the end of what an app held.

use apps::backends::Backends;
use contract::catalogue::{Mount, RunningHost};
use contract::principal::CallContext;
use ports::{CancellationToken, async_trait};
use serde_json::{Value, json};

use crate::hosts::{Failure, Hosts};

#[async_trait]
impl Backends for Hosts {
    fn mounts_of(&self, app: &str) -> Vec<Mount> {
        Hosts::mounts_of(self, app)
    }

    fn running(&self, app: &str) -> Option<(RunningHost, String)> {
        self.running_host(app)
    }

    async fn instance_of(&self, app: &str) -> Result<String, String> {
        Hosts::instance_of(self, app).await
    }

    fn deliver(&self, app: &str, name: &str, data: Value) {
        Hosts::deliver(self, app, name, data);
    }

    async fn read(
        &self,
        app: &str,
        format: &str,
        name: &str,
        bytes: &str,
        context: &CallContext,
        signal: CancellationToken,
    ) -> Result<String, String> {
        let params = json!({ "format": format, "name": name, "bytes": bytes });
        let answer = self
            .reader_invoke(app, params, context.clone(), signal)
            .await
            .map_err(|failure| match failure {
                Failure::Refused(words) => words,
                Failure::Lost => "the app host ended before it answered".into(),
                Failure::LostExecutor => {
                    "the window running this call closed before it answered".into()
                }
            })?;
        match answer.get("text") {
            Some(Value::String(text)) => Ok(text.clone()),
            _ => Err("a reader answers a string".into()),
        }
    }
}

impl sensors::Backends for Hosts {
    fn event(&self, app: &str, name: &str, data: Value) {
        Hosts::event(self, app, name, data);
    }

    fn released(&self, app: &str) {
        Hosts::released(self, app);
    }
}
