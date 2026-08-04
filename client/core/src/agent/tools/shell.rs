//! `shell` — the `execute` tier's only tool, and the reason that tier stays
//! behind a prompt even in trusted mode: the folder allowlist bounds file
//! tools but cannot bound a command.

use std::path::PathBuf;
use std::time::Duration;

use futures_util::future::BoxFuture;
use serde_json::{json, Value};

use super::super::policy::Tier;
use super::{clamp, clamp_line, str_arg, Tool, ToolContext};

const TIMEOUT: Duration = Duration::from_secs(120);
const MAX_OUTPUT_BYTES: usize = 16 * 1024;

pub struct Shell;

impl Tool for Shell {
    fn name(&self) -> &'static str {
        "shell"
    }

    fn description(&self) -> &'static str {
        "Run one shell command and return its output. Use it for things no other tool covers; \
         never inline a multi-line script — write it with write_file and run the file. Executes \
         a program."
    }

    fn parameters(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "command": { "type": "string", "description": "the command line to run" },
                "cwd": { "type": "string", "description": "working directory (default: the first writable granted folder)" },
            },
            "required": ["command"],
        })
    }

    fn tier(&self) -> Option<Tier> {
        Some(Tier::Execute)
    }

    fn title(&self, args: &Value) -> String {
        match args.get("command").and_then(Value::as_str) {
            Some(command) => format!("Run: {}", clamp_line(command, 80)),
            None => "Run a command".to_owned(),
        }
    }

    fn detail(&self, args: &Value) -> Option<String> {
        args.get("command")
            .and_then(Value::as_str)
            .map(|command| clamp(command, 1_000, "\n… [truncated]"))
    }

    fn run<'a>(
        &'a self,
        ctx: &'a ToolContext,
        args: &'a Value,
    ) -> BoxFuture<'a, Result<String, String>> {
        let policy = ctx.policy();
        let args = args.clone();
        Box::pin(async move {
            let command = str_arg(&args, "command")?;
            let cwd: PathBuf = match args.get("cwd").and_then(Value::as_str) {
                Some(raw) => policy.check_path(raw)?,
                // The first writable grant, then any grant: commands usually
                // want to act where the files are.
                None => policy
                    .folders()
                    .iter()
                    .find(|folder| folder.write)
                    .or_else(|| policy.folders().first())
                    .map(|folder| folder.path.clone())
                    .ok_or_else(|| {
                        format!("there is no folder to run in. Granted: {}", policy.granted())
                    })?,
            };

            #[cfg(windows)]
            let mut process = {
                let mut c = tokio::process::Command::new("cmd");
                c.args(["/C", command]);
                c
            };
            #[cfg(not(windows))]
            let mut process = {
                let mut c = tokio::process::Command::new("sh");
                c.args(["-c", command]);
                c
            };

            // `kill_on_drop` is the cancellation path: the loop dropping this
            // future must not leave the command running.
            let child = process
                .current_dir(&cwd)
                .stdin(std::process::Stdio::null())
                .stdout(std::process::Stdio::piped())
                .stderr(std::process::Stdio::piped())
                .kill_on_drop(true)
                .spawn()
                .map_err(|error| format!("could not start the command: {error}"))?;

            let output = tokio::time::timeout(TIMEOUT, child.wait_with_output())
                .await
                .map_err(|_| {
                    format!(
                        "the command was stopped after {} seconds. Run something shorter, or \
                         write output to a file and read it separately.",
                        TIMEOUT.as_secs()
                    )
                })?
                .map_err(|error| format!("the command failed to run: {error}"))?;

            let mut text = String::from_utf8_lossy(&output.stdout).into_owned();
            let stderr = String::from_utf8_lossy(&output.stderr);
            if !stderr.trim().is_empty() {
                text.push_str("\n[stderr]\n");
                text.push_str(stderr.trim_end());
            }
            if !output.status.success() {
                text = format!("[exit code {}]\n{text}", output.status.code().unwrap_or(-1));
            }
            if text.trim().is_empty() {
                text = "(the command produced no output)".to_owned();
            }
            Ok(clamp(&text, MAX_OUTPUT_BYTES, "\n… [output truncated]"))
        })
    }
}
