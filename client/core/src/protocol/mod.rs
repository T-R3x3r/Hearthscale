//! The Hearthscale wire protocol, device side.
//!
//! A hand-written mirror of `packages/protocol` (TypeScript + Zod), which is
//! the single source of truth. Nothing in either type system spans the two, so
//! the checked-in fixture corpus does: see `tests/fixtures.rs` and
//! `packages/protocol/test/fixtures.test.ts`. Change a schema on one side and
//! the other side's suite fails.
//!
//! The normative prose is `docs/mvp/protocol.md`.

mod envelope;
mod errors;
mod messages;
mod pairing;

pub use envelope::{parse_message, Message};
pub use errors::{ParseError, ParseErrorCode, WireErrorCode};
pub use messages::{
    AgentFolder, AgentMode, AgentOptions, AgentSkill, AskKind, Body, ChatAnswer, ChatCancel,
    ChatMessage, ChatSend, DeviceHeartbeat, DeviceHello, FinishReason, HardwareInfo, InferenceAsk,
    InferenceCancel, InferenceChunk, InferenceCompacted, InferenceDone, InferenceError,
    InferenceParams, InferencePart, InferenceRequest, InstalledModel, McpServerState,
    McpServerStatus, PartKind, PartStatus, Platform, Role, ToolSupport, Usage, MESSAGE_TYPES,
    PROTOCOL_VERSION,
};
pub use pairing::{PairInitResponse, PairPollResponse};
