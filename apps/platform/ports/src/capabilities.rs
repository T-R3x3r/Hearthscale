//! The capability index: the tools beyond an agent's own that an app can
//! reach through the bridge, as its view of the catalogue lists them.

use contract::harness::CapabilityEntry;

/// One tool a caller can call now, as a change of the listing names it.
#[derive(Debug, Clone, PartialEq)]
pub struct Callable {
    pub name: String,
    pub source: String,
    pub source_name: String,
    /// The source is a connector, not an app.
    pub connector: bool,
    /// The tool's signature in the words the listing gives it.
    pub signature: String,
}

/// What a search answered: its words, the names it found, and the
/// Marketplace packages that hold matches and are not installed.
#[derive(Debug, Clone, PartialEq)]
pub struct Search {
    pub text: String,
    pub found: Vec<String>,
    /// Each package to offer the person: its id and its name.
    pub suggest: Vec<(String, String)>,
}

pub trait CapabilityIndex: Send + Sync {
    /// The entry a name stands for in the caller's view, whatever its state.
    fn resolve(&self, caller: &str, name: &str) -> Option<CapabilityEntry>;
    /// The deferred listing a prompt carries, sized to the window.
    fn listing(&self, caller: &str, window: u64) -> String;
    /// The tools the caller can call now.
    fn callable(&self, caller: &str) -> Vec<Callable>;
    /// The matches of one or more queries, `limit` of them at most.
    fn search(&self, caller: &str, queries: &[String], limit: Option<f64>) -> Search;
}
