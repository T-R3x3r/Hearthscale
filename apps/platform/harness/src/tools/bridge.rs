//! The bridge: the two tools through which an agent reaches every deferred
//! tool, so the `tools` array a model sees stays fixed. Search reads the
//! catalogue and the agent's own tools that the array leaves out, never
//! asks, and answers each match's whole definition, so a found tool can be
//! called at once; `tool_call` takes any deferred tool by
//! name, found or not, and is expanded by the loop into calls on the
//! underlying tools, so this file holds only its definition.

use ports::async_trait;
use ports::contract::events::PlatformEvent;
use ports::contract::session::Structured;
use serde_json::{Value, json};
use toolkit::js;
use toolkit::schema_text::declaration_of;

use crate::dispatch::ToolRun;
use crate::tools::{Answer, Args, Body, Outcome, Tool, definition};

struct Search;

#[async_trait]
impl Body for Search {
    async fn run(&self, args: &Args, run: &ToolRun) -> Outcome {
        let queries: Vec<String> = match args.get("queries") {
            Some(Value::Array(queries)) => queries
                .iter()
                .filter_map(Value::as_str)
                .filter(|q| !js::trim(q).is_empty())
                .map(String::from)
                .collect(),
            Some(Value::String(query)) => vec![query.clone()],
            _ => Vec::new(),
        };
        if queries.is_empty() {
            return Err("\"queries\" names at least one query".into());
        }
        let limit = args.get("limit").and_then(Value::as_f64);
        let harness = run.harness();
        let answer = harness.ports.capabilities.search(&run.app, &queries, limit);
        for (entry, name) in answer.suggest {
            harness.ports.outlet.emit(PlatformEvent::Suggestion {
                session: run.session.clone(),
                turn: run.turn.clone(),
                entry,
                name,
            });
        }
        // A tool of the agent's own that the request does not list is
        // found by its exact name.
        let named: Vec<_> = harness
            .unlisted(&run.session)
            .into_iter()
            .filter(|t| queries.iter().any(|q| js::trim(q) == t.name()))
            .collect();
        let mut found: Vec<String> = named.iter().map(|t| t.name().to_string()).collect();
        let mut texts: Vec<String> = named
            .iter()
            .map(|t| {
                declaration_of(
                    t.name(),
                    &t.definition.description,
                    &t.definition.parameters,
                    t.declared.as_ref().and_then(|d| d.output.as_ref()),
                )
            })
            .collect();
        if texts.is_empty() || !answer.found.is_empty() {
            texts.push(answer.text);
        }
        found.extend(answer.found);
        Ok(Answer {
            content: crate::tools::text(texts.join("\n\n")),
            structured: json!({ "found": found })
                .as_object()
                .cloned()
                .map(Structured),
            ..Answer::default()
        })
    }
}

struct Call;

#[async_trait]
impl Body for Call {
    async fn run(&self, _args: &Args, _run: &ToolRun) -> Outcome {
        Err("tool_call is expanded by the loop and never runs itself".into())
    }
}

pub fn bridge_tools() -> Vec<Tool> {
    vec![
        Tool::core(
            definition(
                "tool_search",
                "Finds tools beyond the ones listed here by what they do, five by default, and answers each one's whole definition: its description, its input and the type of its result. Call a found tool at once with tool_call.",
                json!({
                    "type": "object",
                    "properties": {
                        "queries": {
                            "type": "array",
                            "items": { "type": "string" },
                            "description": "What the tool should do, or its exact name; one or more",
                        },
                        "limit": { "type": "number", "description": "How many to answer, at most 25" },
                    },
                    "required": ["queries"],
                }),
            ),
            "Search for tools",
            false,
            false,
            Search,
        )
        .brief("Finds tools beyond your list by what they do and answers their definitions; call a found tool with tool_call."),
        Tool::core(
            definition(
                "tool_call",
                "Calls tools beyond the ones listed here: one or more, each by name with its arguments. A tool that tool_search found, or that the prompt or the turn block names, needs no search first. Each call runs as the named tool.",
                json!({
                    "type": "object",
                    "properties": {
                        "calls": {
                            "type": "array",
                            "items": {
                                "type": "object",
                                "properties": {
                                    "name": { "type": "string" },
                                    "arguments": { "type": "object" },
                                },
                                "required": ["name", "arguments"],
                            },
                        },
                    },
                    "required": ["calls"],
                }),
            ),
            "Call tools",
            false,
            false,
            Call,
        )
        .brief("Calls tools beyond your list, each by its name with its arguments."),
    ]
}
