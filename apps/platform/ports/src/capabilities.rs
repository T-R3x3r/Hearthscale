//! The capability index: the tools beyond an agent's own that an app can
//! reach through the bridge, as its view of the catalogue lists them.

use contract::harness::CapabilityEntry;

/// One tool a caller can call now, as a change of the listing names it.
#[derive(Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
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
    /// The connector tools the caller's agent carries as its own: the
    /// callable ones of each attached connector the person keeps loaded
    /// for it.
    fn loaded(&self, caller: &str) -> Vec<CapabilityEntry>;
    /// The tools the caller can call now.
    fn callable(&self, caller: &str) -> Vec<Callable>;
    /// The tools of the named apps the caller can call now, under each
    /// app's name in the apps' order: one line each with its name, the
    /// first sentence of its description and its arguments in words, never
    /// written as a call; each app's first tool, then
    /// each app's second, in the order the app offers them, while the lines
    /// stay under `ceiling` tokens, and the rest by name; none when those
    /// apps offer the caller nothing.
    fn named(&self, caller: &str, apps: &[String], ceiling: u64) -> Option<String>;
    /// The matches of one or more queries, `limit` of them at most.
    fn search(&self, caller: &str, queries: &[String], limit: Option<f64>) -> Search;
    /// The tools the caller can call now that best match a person's
    /// message, as many as a search answers by default, each one line
    /// with its name, the first sentence of its description and its
    /// arguments in words, leaving out the tools named in `own`; none when
    /// no tool matches.
    fn hints(&self, caller: &str, message: &str, own: &[&str]) -> Option<String>;
}
