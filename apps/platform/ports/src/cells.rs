//! The isolates the agent's `exec` programs run in: one per program, which
//! reaches nothing but the tools it may call by name, `args`, `text`,
//! `picture`, `store` and `load`.

use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;

use async_trait::async_trait;
use serde_json::Value;

/// What a running program asks of the harness.
#[derive(Debug, Clone, PartialEq)]
pub enum CellRequest {
    /// A call of a tool by its name, with its arguments.
    Call {
        name: String,
        input: Value,
    },
    /// A value kept for the later programs of the conversation.
    Store {
        key: String,
        value: Value,
    },
    Load {
        key: String,
    },
}

/// What a running program tells the harness.
#[derive(Debug, Clone, PartialEq)]
pub enum CellEvent {
    Text(String),
    /// An asset to show as a picture.
    Picture(String),
    /// It ended on its own: finished, or failed in these words.
    Ended {
        failed: Option<String>,
    },
}

pub type CellAnswer = Pin<Box<dyn Future<Output = Result<Value, String>> + Send>>;

/// What hears a running program. A request is taken at once, in the
/// order the program made it, and answered when its future resolves.
pub trait CellHandler: Send + Sync {
    fn request(&self, request: CellRequest) -> CellAnswer;
    fn told(&self, event: CellEvent);
}

/// One running program.
pub trait Cell: Send + Sync {
    /// Ends the program at once.
    fn stop(&self);
}

#[async_trait]
pub trait Cells: Send + Sync {
    /// Starts a program with the value it reads as `args` and the tool
    /// names it may call; its requests and what it tells reach `handler`.
    async fn start(
        &self,
        code: &str,
        args: Value,
        tools: Vec<String>,
        handler: Arc<dyn CellHandler>,
    ) -> Result<Box<dyn Cell>, String>;
}
