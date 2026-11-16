//! What the file, repository and terminal routes answer.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_with::skip_serializing_none;

use crate::schema::{JsNumber, True};

/// One folder as `GET /fs/list` answers it.
#[derive(Debug, Clone, PartialEq, Serialize, JsonSchema)]
pub struct FsListing {
    pub path: String,
    /// The drive or volume the path sits on, where walking up ends.
    pub root: String,
    pub dirs: Vec<String>,
    pub files: Vec<String>,
}

/// The head of one file as `GET /fs/read` answers it.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, JsonSchema)]
pub struct FsRead {
    pub path: String,
    pub size: JsNumber,
    pub binary: bool,
    pub text: Option<String>,
    /// Set when the text holds only the file's first part.
    pub cut: Option<True>,
}

/// One path `/fs/find` found: the handle of the root it lies in, the name
/// of that root's folder, and the path relative to it.
#[derive(Debug, Clone, PartialEq, Serialize, JsonSchema)]
pub struct FoundEntry {
    pub root: String,
    pub folder: String,
    pub path: String,
    pub dir: bool,
}

/// What `/fs/find` answers: paths inside the roots of the target, best
/// match first.
#[derive(Debug, Clone, PartialEq, Serialize, JsonSchema)]
pub struct FoundFiles {
    pub entries: Vec<FoundEntry>,
    pub truncated: bool,
}

/// What one repository answers about itself.
#[derive(Debug, Clone, PartialEq, Serialize, JsonSchema)]
pub struct VcsRepo {
    pub root: String,
    /// The checked-out branch, empty where HEAD is detached.
    pub branch: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, JsonSchema)]
pub struct VcsRefs {
    pub current: String,
    pub branches: Vec<String>,
}

/// One scope's patch.
#[derive(Debug, Clone, PartialEq, Serialize, JsonSchema)]
pub struct VcsDiff {
    pub patch: String,
    /// The cap cut the patch; what came back is whole files up to the cut.
    pub truncated: bool,
    /// How many changed files the patch leaves out because they lie in the
    /// deny-read set.
    pub hidden: JsNumber,
}

/// What a patch compares: the working tree with the index, the index with
/// `HEAD`, the current branch with a base from where they part, or one
/// commit with its first parent.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum VcsScope {
    Working,
    Staged,
    Branch,
    Commit,
}

/// `GET /vcs/diff`: one scope's patch of a repository.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct VcsDiffQuery {
    pub root: String,
    pub scope: VcsScope,
    /// The ref a `branch` scope compares the current branch against.
    pub base: Option<String>,
    /// The full id of the commit a `commit` scope reads.
    pub commit: Option<String>,
    /// Root-relative pathspecs the patch is narrowed to.
    pub paths: Option<Vec<String>>,
}

/// `GET /vcs/file`: one file whole, as a scope's new side holds it, which
/// the diff panel's unmodified runs are read from: the working tree's copy
/// for `working`, the index's for `staged`, `HEAD`'s for `branch` and the
/// commit's for `commit`.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct VcsFileQuery {
    pub root: String,
    pub scope: VcsScope,
    /// The full id of the commit a `commit` scope reads.
    pub commit: Option<String>,
    /// Relative to the repository's top, as the patch names it.
    pub path: String,
}

/// `GET /vcs/log`: the commits of the current branch that a base does not
/// hold, newest first.
#[derive(Debug, Clone, PartialEq, Serialize, JsonSchema)]
pub struct VcsLog {
    pub commits: Vec<VcsCommit>,
    /// The branch holds more commits than the log answers.
    pub truncated: bool,
}

/// One commit as a log lists it.
#[derive(Debug, Clone, PartialEq, Serialize, JsonSchema)]
pub struct VcsCommit {
    /// The commit's full id.
    pub sha: String,
    /// The first line of its message.
    pub subject: String,
    pub author: String,
    /// When it was made, as an ISO 8601 date.
    pub date: String,
}

/// One file whole, as a scope's new side holds it.
#[derive(Debug, Clone, PartialEq, Serialize, JsonSchema)]
pub struct VcsFile {
    pub text: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum TerminalStatus {
    Running,
    Exited,
}

/// One terminal as `POST /terminals` answers it and as its stream's first
/// frame carries it.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct TerminalSnapshot {
    pub id: String,
    /// The app whose window the terminal was opened in; none for one a
    /// window opened for the person itself.
    pub app: Option<String>,
    /// The folder the shell started in.
    pub cwd: String,
    /// The shell's own name: PowerShell, zsh, bash.
    pub shell: String,
    pub status: TerminalStatus,
    /// The scrollback, capped at the line ring.
    pub history: String,
    #[serialize_always]
    pub exit_code: Option<JsNumber>,
}

/// A frame on `GET /terminals/:id/stream`: the snapshot once, then the
/// bytes as they come, then the exit.
#[derive(Debug, Clone, PartialEq, Serialize, JsonSchema)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum TerminalFrame {
    Snapshot {
        snapshot: TerminalSnapshot,
    },
    Output {
        data: String,
    },
    #[serde(rename_all = "camelCase")]
    Exited {
        exit_code: JsNumber,
    },
}
