//! Who acts, and where the words came from.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_with::skip_serializing_none;

/// Who acts. A surface is one attachment of a client; an app is a package;
/// a view is an app's view hosted by another app; the core is the daemon
/// itself, which appears only as the author of entries it writes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum PrincipalRef {
    Surface { id: String },
    App { id: String },
    View { id: String, host: String },
    Core,
}

impl PrincipalRef {
    /// The words a principal is shown by.
    pub fn words(&self) -> String {
        match self {
            PrincipalRef::Surface { id } => format!("surface:{id}"),
            PrincipalRef::App { id } => format!("app:{id}"),
            PrincipalRef::View { id, host } => format!("view:{host}/{id}"),
            PrincipalRef::Core => "core".into(),
        }
    }
}

/// Where a message or a call came from: the person, the person while a
/// turn ran, an app's backend, an agent, a view, a window's own act
/// outside any conversation, or the platform's own words to the agent.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum Origin {
    User,
    Steer,
    App,
    Agent,
    View,
    Surface,
    Core,
}

/// What every tool call, session write and job carries: who acts, where
/// the words came from, and the chain of principals the call crossed,
/// outermost first.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct CallContext {
    pub principal: PrincipalRef,
    pub origin: Origin,
    pub chain: Vec<PrincipalRef>,
    pub session: Option<String>,
    pub turn: Option<String>,
    pub call: Option<String>,
    pub authority_session: Option<String>,
}
