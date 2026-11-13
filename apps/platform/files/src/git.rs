//! What a repository says about itself, the patch behind the diff panel,
//! and one file whole as a scope's new side holds it.
//!
//! `git` is the person's own program, run here with its stdout alone as
//! the answer: a combined capture, a clipping sentence or a tail cap far
//! under a patch would make the patch unparseable, and a route has no
//! session to spill into. So stdout alone becomes the patch, under
//! `PATCH_BYTES`, keeping the head and dropping the tail at a file
//! boundary so the parser always sees a valid prefix; stderr is kept apart
//! under its own cap and supplies the error sentence; and nothing is
//! written anywhere.
//!
//! A repository's own config can name programs that `git` runs as it reads
//! the index or the contents of files: an fsmonitor hook, a clean filter,
//! an LFS extension, a textconv, a diff driver, a signature check, a fetch of
//! a missing object, and those of its submodules. A command inside the fence
//! can write that config, so every read that reads the index or the contents
//! of files turns each of them off, and where the fence is enforced runs
//! inside it with a read of the repository alone. Finding the repository and
//! its branches reads no index and no file, and runs no such program.

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;

use contract::files::{VcsCommit, VcsDiff, VcsFile, VcsLog, VcsRefs, VcsRepo, VcsScope};
use contract::schema::JsNumber;
use fence::runs::shell_quote;
use fence::{Fence, Folders, RunPolicy, Wrap};
use tokio::io::AsyncReadExt;
use tokio::process::{Child, Command};
use toolkit::paths::{is_inside, is_inside_any, resolve};

/// The most patch or file text one read answers with.
const PATCH_BYTES: usize = 4_000_000;
/// Enough of stderr for `git`'s own sentence about a refusal.
const STDERR_BYTES: usize = 8_000;
/// The wall one `git` run gets before its tree is killed.
const DEADLINE: Duration = Duration::from_secs(10);

/// A process started with no console window of its own.
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const TOO_LARGE: &str = "This file is too large to show whole.";

/// Keeps `git` from fetching an object a partial clone lacks.
const NO_LAZY_FETCH: &str = "GIT_NO_LAZY_FETCH";

/// What keeps `diff` from starting a program for a file: a text conversion,
/// an external diff, or the status of a submodule, which reads it with the
/// submodule's own config.
const NO_DIFF_PROGRAMS: [&str; 3] = [
    "--no-textconv",
    "--no-ext-diff",
    "--ignore-submodules=dirty",
];

struct Outcome {
    stdout: String,
    stderr: String,
    code: Option<i32>,
    /// stdout reached the cap and the tail was dropped.
    truncated: bool,
    timed_out: bool,
}

/// The refusal of a folder that is not there.
fn missing(cwd: &Path) -> Result<(), String> {
    if cwd.exists() {
        Ok(())
    } else {
        Err(format!("{} is not a folder on this device.", cwd.display()))
    }
}

/// One `git` run in `cwd`; it fails in words where the folder or `git`
/// is missing.
async fn git(args: &[&str], cwd: &Path) -> Result<Outcome, String> {
    missing(cwd)?;
    let child = command_in(fence::runs::git_program()?, cwd)
        .args(args)
        .env(NO_LAZY_FETCH, "1")
        .spawn()
        .map_err(|e| {
            if e.kind() == std::io::ErrorKind::NotFound {
                "git is not on this device\u{2019}s PATH. Install git to read a repository.".into()
            } else {
                e.to_string()
            }
        })?;
    capture(child).await
}

/// The folders a `git` run in `cwd` reads: the top of its repository, its
/// git folder and the git folder its worktrees share.
async fn repository_of(cwd: &Path) -> Result<Vec<PathBuf>, String> {
    let named = git(
        &[
            "rev-parse",
            "--path-format=absolute",
            "--show-toplevel",
            "--git-dir",
            "--git-common-dir",
        ],
        cwd,
    )
    .await?;
    let mut folders: Vec<PathBuf> = Vec::new();
    for line in answered(named, "read this repository\u{2019}s changes")?.lines() {
        let folder = resolve(Path::new(toolkit::js::trim(line)));
        if !is_inside_any(&folder, &folders) {
            folders.push(folder);
        }
    }
    Ok(folders)
}

/// The settings that keep `git` from starting a program the repository's own
/// config names, ahead of a read's arguments: no fsmonitor, and no filter
/// driver the repository defines. `git-lfs` runs the LFS extensions a
/// repository defines, so with one of those the `lfs` filter is off too.
async fn programs_off(cwd: &Path) -> Result<Vec<String>, String> {
    let listed = git(&["config", "--list", "--show-scope", "--name-only"], cwd).await?;
    let mut drivers: BTreeSet<String> = BTreeSet::new();
    for line in answered(listed, "read this repository\u{2019}s settings")?.lines() {
        let Some(("local" | "worktree", name)) = line.split_once('\t') else {
            continue;
        };
        if name.starts_with("lfs.extension.") {
            drivers.insert("filter.lfs".into());
        } else if name.starts_with("filter.")
            && let Some((driver, _)) = name.rsplit_once('.')
        {
            drivers.insert(driver.into());
        }
    }
    let settings = std::iter::once("core.fsmonitor=false".to_string()).chain(
        drivers.iter().flat_map(|driver| {
            ["clean=", "smudge=", "process=", "required=false"].map(|key| format!("{driver}.{key}"))
        }),
    );
    Ok(settings.flat_map(|s| ["-c".to_string(), s]).collect())
}

/// One `git` run in `cwd` that reads the index or the contents of files, with
/// every program the repository's config names turned off: inside the fence
/// where it is enforced, given the repository alone and no host. A repository
/// names its own git folders, so one outside it can name any folder, and each
/// is read at most. A Windows container refuses a read-only folder as a current
/// directory, and `git` enters its work tree, so there the top is given to
/// write, and `GIT_OPTIONAL_LOCKS` keeps `git` from writing.
async fn git_reading(args: &[&str], cwd: &Path, fence: &Fence) -> Result<Outcome, String> {
    let off = programs_off(cwd).await?;
    let args: Vec<&str> = off
        .iter()
        .map(String::as_str)
        .chain(args.iter().copied())
        .collect();
    if !fence.enforced() {
        return git(&args, cwd).await;
    }
    missing(cwd)?;
    let mut repository = repository_of(cwd).await?.into_iter();
    let top: Vec<PathBuf> = repository.next().into_iter().collect();
    let beyond = repository.filter(|folder| !fence.floored(folder));
    let (read, write) = if cfg!(windows) {
        (beyond.collect(), top)
    } else {
        (top.into_iter().chain(beyond).collect(), Vec::new())
    };
    let line = std::iter::once("git")
        .chain(args.iter().copied())
        .map(shell_quote)
        .collect::<Vec<_>>()
        .join(" ");
    let fenced = fence
        .wrap(
            &line,
            Wrap {
                cwd: cwd.to_path_buf(),
                policy: RunPolicy {
                    folders: Folders { read, write },
                    hosts: Vec::new(),
                    every_host: None,
                },
                ask_host: None,
                env: vec![
                    ("GIT_OPTIONAL_LOCKS".into(), "0".into()),
                    (NO_LAZY_FETCH.into(), "1".into()),
                ],
                python: None,
            },
        )
        .await?;
    let (program, rest) = fenced
        .argv
        .split_first()
        .ok_or("the fence gave no command")?;
    let outcome = match command_in(program, cwd)
        .args(rest)
        .env_clear()
        .envs(fenced.env.iter().map(|(k, v)| (k, v)))
        .spawn()
    {
        Ok(child) => capture(child).await,
        Err(e) => Err(e.to_string()),
    };
    fenced.release().await;
    outcome
}

/// A command in `cwd` with its output piped, in a process tree of its own.
fn command_in(program: impl AsRef<std::ffi::OsStr>, cwd: &Path) -> Command {
    let mut command = Command::new(program);
    command
        .current_dir(cwd)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    #[cfg(windows)]
    command.creation_flags(CREATE_NO_WINDOW);
    #[cfg(unix)]
    command.process_group(0);
    command
}

/// A started command to its end, its stdout capped and its stderr kept
/// apart. The wall holds until the process has exited, also after it
/// closed its output.
async fn capture(mut child: Child) -> Result<Outcome, String> {
    let pid = child.id();
    let kill = || {
        if let Some(pid) = pid {
            fence::runs::kill_tree(pid);
        }
    };
    let (Some(mut out), Some(mut err)) = (child.stdout.take(), child.stderr.take()) else {
        return Err("git's output is not piped".into());
    };
    let mut stdout = Vec::new();
    let mut stderr = Vec::new();
    let mut truncated = false;
    let mut timed_out = false;
    let (mut out_open, mut err_open) = (true, true);
    let mut out_buf = [0u8; 8192];
    let mut err_buf = [0u8; 8192];
    let wall = tokio::time::sleep(DEADLINE);
    tokio::pin!(wall);
    let status = loop {
        tokio::select! {
            status = child.wait(), if !out_open && !err_open => {
                break status.map_err(|e| e.to_string())?;
            }
            read = out.read(&mut out_buf), if out_open => match read {
                Ok(0) | Err(_) => out_open = false,
                Ok(n) => {
                    stdout.extend_from_slice(&out_buf[..n]);
                    if stdout.len() >= PATCH_BYTES {
                        // The head is the answer, so the rest of the run is
                        // worth nothing: stop reading and end the tree.
                        truncated = true;
                        out_open = false;
                        kill();
                    }
                }
            },
            read = err.read(&mut err_buf), if err_open => match read {
                Ok(0) | Err(_) => err_open = false,
                Ok(n) => {
                    if stderr.len() < STDERR_BYTES {
                        stderr.extend_from_slice(&err_buf[..n]);
                    }
                }
            },
            () = &mut wall, if !timed_out => {
                timed_out = true;
                kill();
            }
        }
    };
    drop(out);
    stdout.truncate(PATCH_BYTES);
    Ok(Outcome {
        stdout: String::from_utf8_lossy(&stdout).into_owned(),
        stderr: String::from_utf8_lossy(&stderr).into_owned(),
        code: status.code(),
        truncated,
        timed_out,
    })
}

/// The outcome's stdout, or `git`'s own sentence as an error.
fn answered(outcome: Outcome, what: &str) -> Result<String, String> {
    if outcome.timed_out {
        return Err(format!("git took longer than ten seconds to {what}."));
    }
    if outcome.code != Some(0) {
        let words = toolkit::js::trim(&outcome.stderr);
        return Err(if words.is_empty() {
            format!("git could not {what}.")
        } else {
            words.to_string()
        });
    }
    Ok(outcome.stdout)
}

/// The longest prefix of a cut patch a parser reads whole: every file
/// before the one the cap fell inside, or every hunk before it where the
/// cap fell inside the first file. A patch with neither boundary is handed
/// over as it stands, for the parser to show as text with its reason.
fn whole_prefix(text: &str) -> String {
    if let Some(file) = text.rfind("\ndiff --git ").filter(|&at| at > 0) {
        return text[..=file].to_string();
    }
    match text.rfind("\n@@ ").filter(|&at| at > 0) {
        Some(hunk) => text[..=hunk].to_string(),
        None => text.to_string(),
    }
}

/// The top of the repository a folder belongs to, as `git` names it, or
/// none where it belongs to none.
pub async fn top_of(path: &Path) -> Result<Option<String>, String> {
    let top = git(&["rev-parse", "--show-toplevel"], path).await?;
    if top.timed_out {
        return Err("git took longer than ten seconds to read this folder.".into());
    }
    if top.code != Some(0) {
        return Ok(None);
    }
    let root = toolkit::js::trim(&top.stdout);
    Ok((!root.is_empty()).then(|| root.to_string()))
}

/// The branch checked out in a repository, empty where `HEAD` is detached.
/// `--show-current` names the branch of a repository with no commits too,
/// where `rev-parse HEAD` has nothing to resolve.
async fn current_branch(root: &Path) -> Result<String, String> {
    let head = git(&["branch", "--show-current"], root).await?;
    Ok(toolkit::js::trim(&answered(head, "read the current branch")?).to_string())
}

/// What `git` says about a folder: the repository it belongs to and the
/// branch checked out there, or none where it is not in one.
pub async fn repo_at(path: &Path) -> Result<Option<VcsRepo>, String> {
    let Some(root) = top_of(path).await? else {
        return Ok(None);
    };
    let branch = current_branch(Path::new(&root)).await?;
    Ok(Some(VcsRepo { root, branch }))
}

/// The branches a `branch` scope can compare against, and the one checked
/// out.
pub async fn refs_of(root: &Path) -> Result<VcsRefs, String> {
    let listed = git(
        &[
            "branch",
            "--format=%(refname:short)",
            "--sort=-committerdate",
        ],
        root,
    )
    .await?;
    let branches = answered(listed, "list the branches")?
        .split('\n')
        .map(|line| toolkit::js::trim(line).to_string())
        .filter(|line| !line.is_empty())
        .collect();
    Ok(VcsRefs {
        current: current_branch(root).await?,
        branches,
    })
}

/// A path relative to a folder, with `/` separators.
fn relative_slashed(base: &Path, path: &Path) -> String {
    let depth = base.components().count();
    path.components()
        .skip(depth)
        .map(|c| c.as_os_str().to_string_lossy().into_owned())
        .collect::<Vec<_>>()
        .join("/")
}

/// The pathspecs that leave each hidden path inside the repository at
/// `root` out, named from its top, since a patch covers the whole
/// repository wherever inside it `root` lies.
async fn exclusions_of(root: &Path, hidden: &[PathBuf]) -> Result<Vec<String>, String> {
    if hidden.is_empty() {
        return Ok(Vec::new());
    }
    let outcome = git(&["rev-parse", "--show-toplevel"], root).await?;
    let top = resolve(Path::new(toolkit::js::trim(&answered(
        outcome,
        "read this repository\u{2019}s changes",
    )?)));
    Ok(hidden
        .iter()
        .filter(|path| is_inside(path, &top))
        .map(|path| {
            format!(
                ":(top,exclude,literal){}",
                relative_slashed(&top, &resolve(path))
            )
        })
        .collect())
}

/// The most commits a log answers.
const LOG_COMMITS: usize = 200;

/// The commits of the current branch that `base` does not hold, newest
/// first, at most `LOG_COMMITS`.
pub async fn log_of(root: &Path, base: &str, fence: &Fence) -> Result<VcsLog, String> {
    let range = format!("{base}..HEAD");
    let count = format!("--max-count={}", LOG_COMMITS + 1);
    let outcome = git_reading(
        &[
            "--no-pager",
            "log",
            "--no-show-signature",
            "--format=%H%x1f%s%x1f%an%x1f%aI%x1e",
            &count,
            &range,
            "--",
        ],
        root,
        fence,
    )
    .await?;
    let text = answered(outcome, "read this branch\u{2019}s commits")?;
    let mut commits: Vec<VcsCommit> = text
        .split('\u{1e}')
        .filter_map(|record| {
            let mut fields = toolkit::js::trim(record).split('\u{1f}');
            Some(VcsCommit {
                sha: fields.next().filter(|sha| !sha.is_empty())?.to_string(),
                subject: fields.next()?.to_string(),
                author: fields.next()?.to_string(),
                date: fields.next()?.to_string(),
            })
        })
        .collect();
    let truncated = commits.len() > LOG_COMMITS;
    commits.truncate(LOG_COMMITS);
    Ok(VcsLog { commits, truncated })
}

/// The `git` command and its arguments that compare a scope: `diff`
/// against the index, the base or the working tree, and `diff-tree` on a
/// commit, against its first parent or, for a root commit, against
/// nothing, with renames found as `diff` finds them.
fn scope_args(scope: VcsScope, against: Option<&str>) -> (&'static str, Vec<String>) {
    match (scope, against) {
        (VcsScope::Staged, _) => ("diff", vec!["--cached".into()]),
        (VcsScope::Branch, Some(base)) => ("diff", vec![format!("{base}...HEAD")]),
        (VcsScope::Commit, Some(commit)) => (
            "diff-tree",
            [
                "-r",
                "-p",
                "-M",
                "--root",
                "--no-commit-id",
                "--diff-merges=first-parent",
                commit,
            ]
            .map(String::from)
            .to_vec(),
        ),
        _ => ("diff", Vec::new()),
    }
}

/// One scope's patch, without anything inside `hidden`; `against` is the
/// base of a `branch` scope or the commit of a `commit` one. `paths` are
/// literal, so no glob or pathspec magic reaches past them. `truncated`
/// says the cap cut the patch, and what comes back is then whole files up
/// to the cut; `hidden` counts the changed files the patch leaves out.
pub async fn diff_of(
    root: &Path,
    scope: VcsScope,
    against: Option<&str>,
    paths: &[String],
    hidden: &[PathBuf],
    fence: &Fence,
) -> Result<VcsDiff, String> {
    let (command, range) = scope_args(scope, against);
    let scoped: Vec<&str> = range.iter().map(String::as_str).collect();
    let literal: Vec<String> = paths.iter().map(|p| format!(":(literal){p}")).collect();
    let exclusions = exclusions_of(root, hidden).await?;
    let changed = |pathspecs: Vec<String>| {
        let scoped = scoped.clone();
        async move {
            let mut args = vec!["--no-pager", command, "--name-only", "-z"];
            args.extend(NO_DIFF_PROGRAMS);
            args.extend(scoped);
            args.push("--");
            args.extend(pathspecs.iter().map(String::as_str));
            let names = answered(
                git_reading(&args, root, fence).await?,
                "read this repository\u{2019}s changes",
            )?;
            Ok::<usize, String>(names.split('\0').filter(|n| !n.is_empty()).count())
        }
    };
    let mut args = vec!["--no-pager", command, "--no-color"];
    args.extend(NO_DIFF_PROGRAMS);
    args.extend(scoped.iter().copied());
    args.push("--");
    args.extend(literal.iter().map(String::as_str));
    args.extend(exclusions.iter().map(String::as_str));
    let outcome = git_reading(&args, root, fence).await?;
    let truncated = outcome.truncated;
    let patch = if truncated {
        whole_prefix(&outcome.stdout)
    } else {
        answered(outcome, "read this repository\u{2019}s changes")?
    };
    let left = if exclusions.is_empty() {
        0
    } else {
        let all = changed(literal.clone()).await?;
        let shown = changed([literal, exclusions].concat()).await?;
        all.saturating_sub(shown)
    };
    Ok(VcsDiff {
        patch,
        truncated,
        hidden: JsNumber(left as f64),
    })
}

/// A file's text, or the refusal of one that is no text: a NUL in its
/// head marks it binary, as the file panel reads it.
fn text_of(text: String) -> Result<VcsFile, FileFailure> {
    if toolkit::js::slice(&text, 0, 8000).contains('\0') {
        return Err(FileFailure::Words("This file is not text.".into()));
    }
    Ok(VcsFile { text })
}

/// Why one file could not be read whole.
pub enum FileFailure {
    /// The working tree's copy failed to open.
    Io(std::io::Error),
    Words(String),
}

/// One file whole, as the scope's new side holds it: the working tree's
/// copy, the index's, `HEAD`'s, or the commit's that `commit` names.
pub async fn file_of(
    root: &Path,
    scope: VcsScope,
    commit: Option<&str>,
    path: &str,
    fence: &Fence,
) -> Result<VcsFile, FileFailure> {
    if scope == VcsScope::Working {
        let full = root.join(path);
        let info = tokio::fs::metadata(&full).await.map_err(FileFailure::Io)?;
        if info.is_dir() {
            return Err(FileFailure::Io(std::io::ErrorKind::IsADirectory.into()));
        }
        if info.len() > PATCH_BYTES as u64 {
            return Err(FileFailure::Words(TOO_LARGE.into()));
        }
        let bytes = tokio::fs::read(&full).await.map_err(FileFailure::Io)?;
        return text_of(String::from_utf8_lossy(&bytes).into_owned());
    }
    let at = match (scope, commit) {
        (VcsScope::Staged, _) => "",
        (VcsScope::Commit, Some(commit)) => commit,
        _ => "HEAD",
    };
    let named = format!("{at}:{path}");
    let outcome = git_reading(
        &["--no-pager", "show", "--no-textconv", &named],
        root,
        fence,
    )
    .await
    .map_err(FileFailure::Words)?;
    if outcome.truncated {
        return Err(FileFailure::Words(TOO_LARGE.into()));
    }
    text_of(answered(outcome, "read this file").map_err(FileFailure::Words)?)
}
