//! What the windows show, as each one reports its tiles: what an agent
//! reads about the window that shows its conversation, and the surface an
//! agent or an app's backend asks that window to open beside it.

use contract::catalogue::OpenedFile;

/// The window that shows a conversation, as an agent reads it.
#[derive(Debug, Clone, PartialEq)]
pub struct Shown {
    /// What the window holds, in words.
    pub words: String,
    /// The apps whose screens the person sees with the conversation: each
    /// app with a tab in the window, in tile order, then each enabled
    /// headless app, whose screens show inside the conversation.
    pub apps: Vec<String>,
}

pub trait Workspace: Send + Sync {
    /// The window that shows a conversation; none while no window shows
    /// it.
    fn shown(&self, session: &str) -> Option<Shown>;
    /// Asks the window that shows the conversation `from` to open an app's
    /// surface beside it, at `path` inside a view or on `file`, a file the
    /// app was handed; answers what it asked for, in words, or why it
    /// cannot, with the surfaces that can open.
    fn open(
        &self,
        from: &str,
        app: &str,
        surface: &str,
        path: Option<&str>,
        file: Option<OpenedFile>,
    ) -> Result<String, String>;
}
