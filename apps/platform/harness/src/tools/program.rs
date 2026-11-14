//! `exec` and `exec_wait`: a program that calls the agent's tools and
//! answers only what it chose to show, and the collection of one that runs
//! on past its answer. The description of `exec` names the agent's own
//! tools, whose arguments their own definitions hold, so it stays the same
//! for a conversation.

use std::sync::Arc;
use std::time::Duration;

use indexmap::IndexSet;
use ports::async_trait;
use serde_json::{Value, json};
use toolkit::js;
use toolkit::schema_text::{sample_arguments, type_of};

use crate::dispatch::ToolRun;
use crate::programs::NOT_FROM_PROGRAMS;
use crate::tools::{
    Answer, Args, Body, Outcome, Tool, definition, number_arg, number_text, string_arg,
};

const YIELD_DEFAULT_S: f64 = 10.0;
const YIELD_MAX_S: f64 = 30.0;
const OUTPUT_DEFAULT: f64 = 10_000.0;

fn yield_of(args: &Args) -> Result<Duration, String> {
    let seconds = number_arg(args, "yield_s")?.unwrap_or(YIELD_DEFAULT_S);
    Ok(Duration::from_secs_f64(seconds.clamp(0.0, YIELD_MAX_S)))
}

fn output_of(args: &Args) -> Result<usize, String> {
    Ok(number_arg(args, "max_output")?
        .unwrap_or(OUTPUT_DEFAULT)
        .max(200.0) as usize)
}

/// What a program may call, of the tools an agent carries.
fn callable(tools: &[Arc<Tool>]) -> Vec<Arc<Tool>> {
    tools
        .iter()
        .filter(|t| !NOT_FROM_PROGRAMS.contains(&t.name()))
        .cloned()
        .collect()
}

fn is_identifier(name: &str) -> bool {
    let mut chars = name.chars();
    chars
        .next()
        .is_some_and(|c| c.is_ascii_alphabetic() || c == '_' || c == '$')
        && chars.all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '$')
}

/// A program that calls the first tool that changes nothing and takes
/// arguments.
fn example(own: &[Arc<Tool>]) -> Vec<String> {
    let found = own.iter().find_map(|t| {
        let sample = sample_arguments(Some(&t.definition.parameters));
        (!t.mutating && is_identifier(t.name()) && !sample.is_empty()).then_some((t, sample))
    });
    let Some((tool, sample)) = found else {
        return Vec::new();
    };
    vec![
        "Example:".into(),
        format!(
            "const r = await tools.{}({});",
            tool.name(),
            js::stringify(&Value::Object(sample))
        ),
        "text(r.text.slice(0, 500));".into(),
    ]
}

fn description(own: &[Arc<Tool>]) -> String {
    let names: Vec<&str> = own.iter().map(|t| t.name()).collect();
    let typed: Vec<String> = own
        .iter()
        .filter_map(|t| {
            let output = t.declared.as_ref()?.output.as_ref()?;
            Some(format!("{} → {}", t.name(), type_of(output)))
        })
        .collect();
    let mut lines = vec![
        "Runs a JavaScript program that calls your tools; the answer is only what the program passes to text(). Use it for many calls, or for calls that depend on each other.".to_string(),
        "It is JavaScript in a bare engine, not Python and not Node: no import, require, fs, process, console or timers. It reaches files, commands and everything else only through your tools. Top-level await works.".into(),
        format!(
            "await tools.<name>({{ ...arguments }}) calls a tool with the arguments its definition names: {}, or a tool of the listing or one tool_search found, as tools[\"<its name>\"]. It resolves to {{ text, structured, assets, links }}; a refused or failed call rejects with the reason.",
            names.join(", ")
        ),
    ];
    if !typed.is_empty() {
        lines.push(format!(
            "A typed result's fields are also beside text: {}.",
            typed.join("; ")
        ));
    }
    lines.extend([
        "text(value) adds to the answer, picture(assetId) shows a picture, store(key, value) and load(key) keep JSON values between programs of this conversation.".to_string(),
        "A program still running after yield_s seconds answers with its cell number and runs on; collect it with exec_wait.".into(),
    ]);
    lines.extend(example(own));
    lines.join("\n")
}

struct Exec {
    own: Vec<Arc<Tool>>,
}

#[async_trait]
impl Body for Exec {
    async fn run(&self, args: &Args, run: &ToolRun) -> Outcome {
        let code = string_arg(args, "code", true)?;
        let harness = run.harness().clone();
        let names: IndexSet<String> = self
            .own
            .iter()
            .map(|t| t.name().to_string())
            .chain(
                harness
                    .ports
                    .capabilities
                    .callable(&run.app)
                    .into_iter()
                    .map(|c| c.name),
            )
            .collect();
        let cell = harness
            .start_program(run, &code, &self.own, names.into_iter().collect())
            .await?;
        // A stop of the turn while the program is being waited for stops it.
        let stopping = {
            let harness = harness.clone();
            let cell = cell.clone();
            let signal = run.signal.clone();
            tokio::spawn(async move {
                signal.cancelled().await;
                harness.stop_program(&cell, "stopped with the turn");
            })
        };
        let content = harness
            .answer_program(&cell, yield_of(args)?, output_of(args)?, &run.signal)
            .await;
        stopping.abort();
        Ok(Answer {
            content,
            ..Answer::default()
        })
    }
}

struct ExecWait;

#[async_trait]
impl Body for ExecWait {
    async fn run(&self, args: &Args, run: &ToolRun) -> Outcome {
        let Some(id) = number_arg(args, "cell")? else {
            return Err("\"cell\" is required".into());
        };
        let harness = run.harness().clone();
        let whole = (id >= 0.0 && id.fract() == 0.0).then_some(id as u64);
        let Some(cell) = whole.and_then(|id| harness.program_of(&run.session, id)) else {
            return match whole.and_then(|id| harness.program_ended(&run.session, id)) {
                Some(ended) => Ok(Answer::text(ended)),
                None => Err(format!(
                    "there is no program {} in this conversation",
                    number_text(id)
                )
                .into()),
            };
        };
        if args.get("stop") == Some(&Value::Bool(true)) {
            harness.stop_program(&cell, "stopped by the agent");
        }
        let content = harness
            .answer_program(&cell, yield_of(args)?, output_of(args)?, &run.signal)
            .await;
        Ok(Answer {
            content,
            ..Answer::default()
        })
    }
}

/// `exec` and `exec_wait` for an agent that carries `own`, the tools a
/// program may call.
pub fn program_tools(own: &[Arc<Tool>]) -> Vec<Tool> {
    let own = callable(own);
    vec![
        Tool::core(
            definition(
                "exec",
                &description(&own),
                json!({
                    "type": "object",
                    "properties": {
                        "code": { "type": "string", "description": "The JavaScript program" },
                        "yield_s": {
                            "type": "number",
                            "description": format!("Seconds to wait for the end before answering with the output so far (default {}, at most {})", number_text(YIELD_DEFAULT_S), number_text(YIELD_MAX_S)),
                        },
                        "max_output": {
                            "type": "number",
                            "description": format!("The most characters of output one answer carries (default {})", number_text(OUTPUT_DEFAULT)),
                        },
                    },
                    "required": ["code"],
                }),
            ),
            "Run a program",
            false,
            false,
            Exec { own },
        )
        .brief("Runs a JavaScript program that calls your tools as await tools.<name>({ ...arguments }) and answers only what it passes to text(). It is not Python and has no import, fs, process or console. Use it for many calls, or for calls that depend on each other."),
        Tool::core(
            definition(
                "exec_wait",
                "Collects a program that runs on as a cell: answers its output since the last answer, or its end. stop ends it first.",
                json!({
                    "type": "object",
                    "properties": {
                        "cell": { "type": "number", "description": "The cell number exec answered" },
                        "yield_s": {
                            "type": "number",
                            "description": format!("Seconds to wait for the end (default {}, at most {})", number_text(YIELD_DEFAULT_S), number_text(YIELD_MAX_S)),
                        },
                        "stop": { "type": "boolean", "description": "Stop the program" },
                        "max_output": {
                            "type": "number",
                            "description": format!("The most characters of output the answer carries (default {})", number_text(OUTPUT_DEFAULT)),
                        },
                    },
                    "required": ["cell"],
                }),
            ),
            "Collect a program",
            false,
            false,
            ExecWait,
        ),
    ]
}
