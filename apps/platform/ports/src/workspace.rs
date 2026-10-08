//! What the windows show, as each one reports its tiles: the words an
//! agent reads about the window that shows its conversation, and the
//! surface an agent asks that window to open beside it.

pub trait Workspace: Send + Sync {
    /// What the window that shows a conversation holds, in the words an
    /// agent reads; none while no window shows it.
    fn words(&self, session: &str) -> Option<String>;
    /// Asks the window that shows the conversation `from` to open an app's
    /// surface beside it; answers what it asked for, in words, or why it
    /// cannot, with the surfaces that can open.
    fn open(&self, from: &str, app: &str, surface: &str) -> Result<String, String>;
}
