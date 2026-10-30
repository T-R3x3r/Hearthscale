//! `/vcs`: what `git` says about a folder, the branches a comparison may
//! use, the commits of the current branch that a base does not hold, one
//! scope's patch, and one file whole as the scope's new side holds it. A
//! read's path follows the panel's path rule, and so does every path
//! inside the repository a read names; a patch leaves out what
//! the deny-read set holds and says how many changed files that is. `git`
//! reads a whole repository wherever in it a read starts, so a view reads
//! only a repository whose top lies inside its app's mounts.

use std::path::{Path, PathBuf};

use authority::Error;
use authority::principals::Caller;
use axum::extract::{RawQuery, State};
use axum::routing::get;
use axum::{Extension, Router};
use contract::files::VcsScope;
use contract::surface::ErrorCode;
use toolkit::paths::{is_inside, is_within, resolve};

use crate::git::{FileFailure, Reader, diff_of, file_of, log_of, refs_of, repo_at, top_of};
use crate::{Answer, Kind, Query, Shared, ok, read_refusal, refuse_denied};

/// The refusal of a repository a view reads that reaches past its app's
/// mounts.
const PAST_MOUNTS_WORDS: &str =
    "This folder belongs to a repository that reaches past the folders the person gave this app.";

pub fn routes() -> Router<Shared> {
    Router::new()
        .route("/repo", get(repo))
        .route("/refs", get(refs))
        .route("/log", get(log))
        .route("/diff", get(diff))
        .route("/file", get(file))
}

fn invalid(words: String) -> Error {
    Error::refused(ErrorCode::Invalid, words)
}

/// A ref name as `git check-ref-format` allows it, without the flags a
/// value could smuggle in.
fn is_ref_name(base: &str) -> bool {
    !base.is_empty()
        && !base.starts_with('-')
        && !base
            .chars()
            .any(|c| toolkit::js::is_space(c) || "~^:?*[\\".contains(c))
}

/// A commit's full id, forty or sixty-four hexadecimal digits.
fn is_commit_id(id: &str) -> bool {
    matches!(id.len(), 40 | 64) && id.chars().all(|c| c.is_ascii_hexdigit())
}

fn scope_of(query: &Query) -> Result<VcsScope, Error> {
    let scope = match query.get("scope") {
        Some("working") => VcsScope::Working,
        Some("staged") => VcsScope::Staged,
        Some("branch") => VcsScope::Branch,
        Some("commit") => VcsScope::Commit,
        _ => {
            return Err(Error::refused(
                ErrorCode::Invalid,
                "scope is working, staged, branch or commit",
            ));
        }
    };
    if scope == VcsScope::Commit && !query.given("commit").is_some_and(is_commit_id) {
        return Err(Error::refused(
            ErrorCode::Invalid,
            "commit is the full id of a commit",
        ));
    }
    Ok(scope)
}

/// A base ref the query names, refused when it is missing or is no ref
/// name.
fn base_of(query: &Query) -> Result<&str, Error> {
    let base = query
        .given("base")
        .ok_or_else(|| Error::refused(ErrorCode::Invalid, "base is required"))?;
    if !is_ref_name(base) {
        return Err(Error::refused(ErrorCode::Invalid, "base is not a ref name"));
    }
    Ok(base)
}

/// A repository's root as the panel path rule reads it, with its app; for
/// a view, refused when the repository's top lies outside its app's
/// mounts.
async fn repository(
    files: &Shared,
    caller: &Caller,
    query: &Query,
) -> Result<(PathBuf, String), Error> {
    let (root, app) = files.panel_path(caller, query, "root")?;
    if caller.view.is_some()
        && let Some(top) = top_of(&root).await.map_err(invalid)?
        && files.outside_mounts(caller, Path::new(&top), &app)
    {
        return Err(Error::refused(ErrorCode::Refused, PAST_MOUNTS_WORDS));
    }
    Ok((root, app))
}

async fn repo(
    State(files): State<Shared>,
    Extension(caller): Extension<Caller>,
    RawQuery(query): RawQuery,
) -> Answer {
    let (path, app) = files.panel_path(&caller, &Query::of(query.as_deref()), "path")?;
    let repo = repo_at(&path).await.map_err(invalid)?;
    if let Some(found) = &repo
        && files.outside_mounts(&caller, Path::new(&found.root), &app)
    {
        return Err(Error::refused(ErrorCode::Refused, PAST_MOUNTS_WORDS));
    }
    ok(repo)
}

async fn refs(
    State(files): State<Shared>,
    Extension(caller): Extension<Caller>,
    RawQuery(query): RawQuery,
) -> Answer {
    let (root, _) = repository(&files, &caller, &Query::of(query.as_deref())).await?;
    ok(refs_of(&root).await.map_err(invalid)?)
}

async fn log(
    State(files): State<Shared>,
    Extension(caller): Extension<Caller>,
    RawQuery(query): RawQuery,
) -> Answer {
    let query = Query::of(query.as_deref());
    let (root, app) = repository(&files, &caller, &query).await?;
    let base = base_of(&query)?;
    let reader = Reader {
        fence: &files.fence,
        app: &app,
    };
    ok(log_of(&root, base, &reader).await.map_err(invalid)?)
}

async fn diff(
    State(files): State<Shared>,
    Extension(caller): Extension<Caller>,
    RawQuery(query): RawQuery,
) -> Answer {
    let query = Query::of(query.as_deref());
    let (root, app) = repository(&files, &caller, &query).await?;
    let scope = scope_of(&query)?;
    let against = match scope {
        VcsScope::Branch => Some(base_of(&query)?),
        VcsScope::Commit => query.given("commit"),
        VcsScope::Working | VcsScope::Staged => None,
    };
    let hidden = files.denied_for(&app).to_vec();
    let paths: Vec<String> = query
        .all("paths")
        .into_iter()
        .filter(|p| !p.starts_with('-'))
        .map(String::from)
        .collect();
    for path in &paths {
        refuse_denied(&resolve(&root.join(path)), &hidden, files.data_root())?;
    }
    let reader = Reader {
        fence: &files.fence,
        app: &app,
    };
    let patch = diff_of(&root, scope, against, &paths, &hidden, &reader)
        .await
        .map_err(invalid)?;
    ok(patch)
}

async fn file(
    State(files): State<Shared>,
    Extension(caller): Extension<Caller>,
    RawQuery(query): RawQuery,
) -> Answer {
    let query = Query::of(query.as_deref());
    let (root, app) = repository(&files, &caller, &query).await?;
    let scope = scope_of(&query)?;
    let raw = query
        .given("path")
        .ok_or_else(|| Error::refused(ErrorCode::Invalid, "path is required"))?;
    let full = resolve(&root.join(raw));
    if full == root || !is_inside(&full, &root) || !is_within(&full, &root) {
        return Err(Error::refused(
            ErrorCode::Invalid,
            "path is not inside the repository",
        ));
    }
    refuse_denied(&full, files.denied_for(&app), files.data_root())?;
    let relative = full
        .components()
        .skip(root.components().count())
        .map(|c| c.as_os_str().to_string_lossy().into_owned())
        .collect::<Vec<_>>()
        .join("/");
    let reader = Reader {
        fence: &files.fence,
        app: &app,
    };
    match file_of(&root, scope, query.given("commit"), &relative, &reader).await {
        Ok(text) => ok(text),
        Err(FileFailure::Io(e)) => Err(read_refusal(&e, Kind::File, "open", &full)),
        Err(FileFailure::Words(words)) => Err(invalid(words)),
    }
}
