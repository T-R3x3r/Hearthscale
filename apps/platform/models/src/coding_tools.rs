//! The coding tools `hearthscale launch` starts on the model API, in one
//! table: each tool's word, its name, the variables kept from it, the
//! variables it gets and the arguments before the person's own. A tool is
//! set up by its environment and its command line alone, so no file of it
//! changes, and the token reaches it only through its environment, since
//! every user of a device may read a process's arguments.

/// One piece of a value a tool gets.
pub enum Part {
    Text(&'static str),
    /// The model API's address, `http://127.0.0.1:<port>`.
    Address,
    /// The model's id on the model API.
    Model,
    /// The tokens one request of the model may hold; a value with this
    /// piece is left out where the Server states none.
    Context,
}

/// The value of a variable a tool gets.
pub enum Value {
    Parts(&'static [Part]),
    Token,
}

/// One argument a tool gets.
pub enum Arg {
    Parts(&'static [Part]),
    /// Claude Code's inline settings, `{"env": …}`: every variable the
    /// tool gets but the token, and each kept-out variable empty, which
    /// wins over the `env` of the person's own settings files.
    Settings,
}

pub struct CodingTool {
    /// The word `hearthscale launch` takes, which is also the tool's
    /// program on the path.
    pub word: &'static str,
    pub name: &'static str,
    /// The variables that would send the tool's requests elsewhere, name
    /// another model, or carry another key or header.
    pub cleared: &'static [&'static str],
    pub env: &'static [(&'static str, Value)],
    pub args: &'static [Arg],
}

/// Every coding tool `hearthscale launch` starts.
pub const CODING_TOOLS: &[CodingTool] = &[
    CodingTool {
        word: "claude",
        name: "Claude Code",
        cleared: &[
            "ANTHROPIC_API_KEY",
            "ANTHROPIC_CUSTOM_HEADERS",
            "ANTHROPIC_UNIX_SOCKET",
            "ANTHROPIC_SMALL_FAST_MODEL",
            "ANTHROPIC_DEFAULT_MODEL",
            "ANTHROPIC_CUSTOM_MODEL_OPTION",
            "CLAUDE_CODE_API_BASE_URL",
            "CLAUDE_CODE_USE_BEDROCK",
            "CLAUDE_CODE_USE_VERTEX",
            "CLAUDE_CODE_USE_FOUNDRY",
            "CLAUDE_CODE_USE_ANTHROPIC_AWS",
            "CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD",
            "CLAUDE_CODE_USE_MANTLE",
            "CLAUDE_CODE_USE_GATEWAY",
            "CLAUDE_CODE_SUBAGENT_MODEL",
            "CLAUDE_CODE_SUBAGENT_MODEL_FORCE",
            "CLAUDE_CODE_WORKFLOW_SUBAGENT_MODEL",
            "CLAUDE_CODE_AUTO_MODE_MODEL",
            "CLAUDE_CODE_BG_CLASSIFIER_MODEL",
        ],
        env: &[
            ("ANTHROPIC_BASE_URL", Value::Parts(&[Part::Address])),
            ("ANTHROPIC_AUTH_TOKEN", Value::Token),
            ("ANTHROPIC_MODEL", Value::Parts(&[Part::Model])),
            (
                "ANTHROPIC_DEFAULT_FABLE_MODEL",
                Value::Parts(&[Part::Model]),
            ),
            ("ANTHROPIC_DEFAULT_OPUS_MODEL", Value::Parts(&[Part::Model])),
            (
                "ANTHROPIC_DEFAULT_SONNET_MODEL",
                Value::Parts(&[Part::Model]),
            ),
            (
                "ANTHROPIC_DEFAULT_HAIKU_MODEL",
                Value::Parts(&[Part::Model]),
            ),
            (
                "CLAUDE_CODE_MAX_CONTEXT_TOKENS",
                Value::Parts(&[Part::Context]),
            ),
        ],
        args: &[
            Arg::Settings,
            Arg::Parts(&[Part::Text("--model="), Part::Model]),
        ],
    },
    CodingTool {
        word: "codex",
        name: "Codex",
        cleared: &[],
        env: &[("HEARTHSCALE_MODEL_API_TOKEN", Value::Token)],
        args: &[
            Arg::Parts(&[Part::Text(
                "--config=model_providers.hearthscale.name=\"Hearthscale\"",
            )]),
            Arg::Parts(&[
                Part::Text("--config=model_providers.hearthscale.base_url=\""),
                Part::Address,
                Part::Text("/v1\""),
            ]),
            Arg::Parts(&[Part::Text(
                "--config=model_providers.hearthscale.wire_api=\"responses\"",
            )]),
            Arg::Parts(&[Part::Text(
                "--config=model_providers.hearthscale.env_key=\"HEARTHSCALE_MODEL_API_TOKEN\"",
            )]),
            Arg::Parts(&[Part::Text("--config=model_provider=\"hearthscale\"")]),
            Arg::Parts(&[Part::Text("--config=model_context_window="), Part::Context]),
            Arg::Parts(&[Part::Text("--model="), Part::Model]),
        ],
    },
];

/// The tool a word names, or none.
pub fn coding_tool(word: &str) -> Option<&'static CodingTool> {
    CODING_TOOLS.iter().find(|tool| tool.word == word)
}

/// What a tool starts with besides the variables kept from it: the
/// variables it gets, and the arguments before the person's own.
pub struct Launch {
    pub env: Vec<(&'static str, String)>,
    pub args: Vec<String>,
}

impl CodingTool {
    /// The tool's start on a model: each value made of its pieces, and as
    /// both `NO_PROXY` and `no_proxy` each host of the lists in `no_proxy`,
    /// the person's values of the two, once, then `127.0.0.1`, so no proxy
    /// setting catches a request to the model API.
    pub fn launch(
        &self,
        address: &str,
        model: &str,
        context: Option<u64>,
        token: &str,
        no_proxy: &[String],
    ) -> Launch {
        let made = |parts: &[Part]| -> Option<String> {
            parts
                .iter()
                .try_fold(String::new(), |made, part| match part {
                    Part::Text(text) => Some(made + text),
                    Part::Address => Some(made + address),
                    Part::Model => Some(made + model),
                    Part::Context => context.map(|tokens| format!("{made}{tokens}")),
                })
        };
        let mut bypassed: Vec<&str> = Vec::new();
        let hosts = no_proxy.iter().flat_map(|list| list.split(','));
        for host in hosts.map(str::trim).chain(["127.0.0.1"]) {
            if !host.is_empty() && !bypassed.contains(&host) {
                bypassed.push(host);
            }
        }
        let no_proxy = bypassed.join(",");
        let mut shown: Vec<(&'static str, String)> = self
            .env
            .iter()
            .filter_map(|(name, value)| match value {
                Value::Parts(parts) => made(parts).map(|value| (*name, value)),
                Value::Token => None,
            })
            .collect();
        shown.push(("NO_PROXY", no_proxy.clone()));
        shown.push(("no_proxy", no_proxy));
        let args = self
            .args
            .iter()
            .filter_map(|arg| match arg {
                Arg::Parts(parts) => made(parts),
                Arg::Settings => {
                    let cleared = self.cleared.iter().map(|name| (*name, String::new()));
                    let env: serde_json::Map<String, serde_json::Value> = cleared
                        .chain(shown.iter().cloned())
                        .map(|(name, value)| (name.to_string(), value.into()))
                        .collect();
                    Some(format!("--settings={}", serde_json::json!({ "env": env })))
                }
            })
            .collect();
        let mut env = shown;
        env.extend(self.env.iter().filter_map(|(name, value)| match value {
            Value::Token => Some((*name, token.to_string())),
            Value::Parts(_) => None,
        }));
        Launch { env, args }
    }
}
