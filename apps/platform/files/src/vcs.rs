//! `/vcs`: what `git` says about a folder, the branches a comparison may
//! use, one scope's patch, and one file whole as the scope's new side
//! holds it. A read's path follows the panel's path rule, and so does
//! every path inside the repository a read names; a patch leaves out what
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

use crate::git::{FileFailure, Reader, diff_of, file_of, refs_of, repo_at, top_of};
use crate::{Answer, Kind, Query, Shared, ok, read_refusal, refuse_denied};

/// The refusal of a repository a view reads that reaches past its app's
/// mounts.
const PAST_MOUNTS_WORDS: &str =
    "This folder belongs to a repository that reaches past the folders the person gave this app.";

pub fn routes() -> Router<Shared> {
    Router::new()
        .route("/repo", get(repo))
        .route("/refs", get(refs))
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

fn scope_of(query: &Query) -> Result<VcsScope, Error> {
    match query.get("scope") {
        Some("working") => Ok(VcsScope::Working),
        Some("staged") => Ok(VcsScope::Staged),
        Some("branch") => Ok(VcsScope::Branch),
        _ => Err(Error::refused(
            ErrorCode::Invalid,
            "scope is working, staged or branch",
        )),
    }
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

async fn diff(
    State(files): State<Shared>,
    Extension(caller): Extension<Caller>,
    RawQuery(query): RawQuery,
) -> Answer {
    let query = Query::of(query.as_deref());
    let (root, app) = repository(&files, &caller, &query).await?;
    let scope = scope_of(&query)?;
    if scope == VcsScope::Branch && query.given("base").is_none() {
        return Err(Error::refused(ErrorCode::Invalid, "base is required"));
    }
    if query.get("base").is_some_and(|base| !is_ref_name(base)) {
        return Err(Error::refused(ErrorCode::Invalid, "base is not a ref name"));
    }
    let hidden = files.denied_for(&app).to_vec();
    let paths: Vec<String> = query
        .all("paths")
        .into_iter()
        .filter(|p| !p.starts_with('-'))
        .map(String::from)
        .collect();
    for path in &paths {
        refuse_denied(&resolve(&root.join(path)), &hidden)?;
    }
    let reader = Reader {
        fence: &files.fence,
        app: &app,
    };
    let patch = diff_of(&root, scope, query.given("base"), &paths, &hidden, &reader)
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
    refuse_denied(&full, files.denied_for(&app))?;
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
    match file_of(&root, scope, &relative, &reader).await {
        Ok(text) => ok(text),
        Err(FileFailure::Io(e)) => Err(read_refusal(&e, Kind::File, "open", &full)),
        Err(FileFailure::Words(words)) => Err(invalid(words)),
    }
}
