//! The model API: the person's switch that opens a loopback port of the
//! platform to the programs they start outside Hearthscale, its address
//! and token, the models it serves, the coding tools it starts, and the
//! command line a terminal runs to start one.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_with::skip_serializing_none;

/// A coding tool `hearthscale launch` starts on the model API.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum CodingTool {
    /// Claude Code, the program `claude`.
    Claude,
    /// Codex CLI, the program `codex`.
    Codex,
}

impl CodingTool {
    pub const ALL: [CodingTool; 2] = [CodingTool::Claude, CodingTool::Codex];

    /// The program's name on the path, which is also the word
    /// `hearthscale launch` takes.
    pub fn program(self) -> &'static str {
        match self {
            CodingTool::Claude => "claude",
            CodingTool::Codex => "codex",
        }
    }

    /// The tool a word names, or none.
    pub fn named(word: &str) -> Option<CodingTool> {
        CodingTool::ALL
            .into_iter()
            .find(|tool| tool.program() == word)
    }
}

/// One model the model API serves: the id a request names, the name the
/// model shows under, and the name of the device whose Server runs it. The
/// id is given the first time the model API names the model and kept from
/// then on: the model's name in lower case, each run of characters other
/// than ASCII letters, digits, `.` and `_` one hyphen, and for a model on
/// another device `@` and that device's name made the same way, with `-2`,
/// `-3` and on before the `@` where another model holds the id.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct ModelApiModel {
    pub id: String,
    pub name: String,
    pub device: String,
    /// The tokens one request may hold: the context the model is loaded
    /// with on its Server, or else the one that Server plans to load it
    /// with in the memory free now; none where the Server states none.
    pub context_tokens: Option<u64>,
}

/// A coding tool, and whether its program is on this device's path.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ModelApiTool {
    pub tool: CodingTool,
    pub installed: bool,
}

/// `GET /model-api`, `PUT /model-api` and `POST /model-api/token`: the
/// person's switch, the address the programs reach, why the port does not
/// listen as the switch says, the token every request carries, the models
/// it serves now and the coding tools on this device.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ModelApiState {
    /// Off until the person turns it on; while it is off the port is
    /// closed.
    pub on: bool,
    /// `http://127.0.0.1:<port>`; the OpenAI routes hang off its `/v1`.
    pub address: String,
    /// Why the port does not listen while the switch is on, such as
    /// another program that holds it.
    pub problem: Option<String>,
    /// None before the model API is first turned on.
    pub token: Option<String>,
    pub models: Vec<ModelApiModel>,
    pub tools: Vec<ModelApiTool>,
}

/// `GET /model-api/launch?tool=<tool>&model=<id>`: what a terminal runs,
/// in the folder the person chose, to start a coding tool on a model:
/// this device's platform program, by its full path, with
/// `launch <tool> --model <id>`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ModelApiLaunch {
    pub program: String,
    pub args: Vec<String>,
}
