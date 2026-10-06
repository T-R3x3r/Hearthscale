//! `/fs`: a folder's folders and files by name, the head of a file, a
//! whole file or one range of it, and the composer's search of a target's
//! root.

use std::path::{Component, Path, PathBuf};

use authority::principals::Caller;
use axum::extract::{RawQuery, State};
use axum::http::{HeaderMap, HeaderValue, header};
use axum::routing::get;
use axum::{Extension, Router};
use contract::files::{FoundEntry, FoundFiles, FsListing, FsRead};
use contract::schema::JsNumber;
use contract::surface::ErrorCode;
use harness::project_root;
use contract::app::AgentDefinition;
use contract::session::{RootKind, SessionRoot};
use toolkit::js::{locale_compare_base, number};
use toolkit::walk::{rank_matches, walk_root};

use crate::{Answer, Kind, NOT_A_FILE, No, Query, Shared, no, ok, read_refusal};

/// Only the head of a file is ever shown, so only the head is read.
const HEAD_BYTES: usize = 256 * 1024;

/// The bytes whose NUL marks a file binary.
const SNIFF_BYTES: usize = 8000;

/// The most `raw` answers a view with: what the view bridge carries.
const VIEW_RAW_BYTES: u64 = 64 * 1024 * 1024;

/// How many paths `find` answers when no limit is named.
const FIND_LIMIT: f64 = 50.0;

pub fn routes() -> Router<Shared> {
    Router::new()
        .route("/find", get(find))
        .route("/list", get(list))
        .route("/read", get(read))
        .route("/raw", get(raw))
}

/// The drive or volume a resolved path sits on: where walking up ends.
fn volume_of(path: &Path) -> String {
    path.components()
        .take_while(|c| matches!(c, Component::Prefix(_) | Component::RootDir))
        .collect::<PathBuf>()
        .to_string_lossy()
        .into_owned()
}

/// Whether an entry carries the hidden attribute, which Windows keeps in
/// a file attribute rather than in the name.
#[cfg(windows)]
fn hidden(entry: &std::fs::DirEntry) -> bool {
    use std::os::windows::fs::MetadataExt;
    const FILE_ATTRIBUTE_HIDDEN: u32 = 0x2;
    entry
        .metadata()
        .is_ok_and(|m| m.file_attributes() & FILE_ATTRIBUTE_HIDDEN != 0)
}

#[cfg(not(windows))]
fn hidden(_: &std::fs::DirEntry) -> bool {
    false
}

async fn list(
    State(files): State<Shared>,
    Extension(caller): Extension<Caller>,
    RawQuery(query): RawQuery,
) -> Answer {
    let (path, _) = files.panel_path(&caller, &Query::of(query.as_deref()), "path")?;
    let listed = tokio::task::spawn_blocking({
        let path = path.clone();
        move || -> std::io::Result<(Vec<String>, Vec<String>)> {
            let mut dirs = Vec::new();
            let mut names = Vec::new();
            for entry in std::fs::read_dir(&path)?.flatten() {
                let name = entry.file_name().to_string_lossy().into_owned();
                if name.starts_with('.') || hidden(&entry) {
                    continue;
                }
                match entry.file_type() {
                    Ok(t) if t.is_dir() => dirs.push(name),
                    Ok(t) if t.is_file() => names.push(name),
                    _ => {}
                }
            }
            Ok((dirs, names))
        }
    })
    .await
    .map_err(|e| No::Failed(e.to_string()))?;
    let (mut dirs, mut names) =
        listed.map_err(|e| read_refusal(&e, Kind::Folder, "scandir", &path))?;
    dirs.sort_by(|a, b| locale_compare_base(a, b));
    names.sort_by(|a, b| locale_compare_base(a, b));
    ok(FsListing {
        root: volume_of(&path),
        path: path.to_string_lossy().into_owned(),
        dirs,
        files: names,
    })
}

/// The size of a file a read names, refused in words where it is missing
/// or a folder.
async fn file_size(path: &Path) -> Result<u64, No> {
    let info = tokio::fs::metadata(path)
        .await
        .map_err(|e| read_refusal(&e, Kind::File, "stat", path))?;
    if !info.is_file() {
        return Err(no(ErrorCode::Invalid, NOT_A_FILE));
    }
    Ok(info.len())
}

async fn read(
    State(files): State<Shared>,
    Extension(caller): Extension<Caller>,
    RawQuery(query): RawQuery,
) -> Answer {
    let (path, _) = files.panel_path(&caller, &Query::of(query.as_deref()), "path")?;
    let size = file_size(&path).await?;
    let head = tokio::task::spawn_blocking({
        let path = path.clone();
        move || -> std::io::Result<Vec<u8>> {
            use std::io::Read;
            let mut head = Vec::with_capacity(HEAD_BYTES);
            std::fs::File::open(&path)?
                .take(HEAD_BYTES as u64)
                .read_to_end(&mut head)?;
            Ok(head)
        }
    })
    .await
    .map_err(|e| No::Failed(e.to_string()))?
    .map_err(|e| read_refusal(&e, Kind::File, "open", &path))?;
    let binary = head[..head.len().min(SNIFF_BYTES)].contains(&0);
    ok(FsRead {
        path: path.to_string_lossy().into_owned(),
        size: JsNumber(size as f64),
        binary,
        text: (!binary).then(|| String::from_utf8_lossy(&head).into_owned()),
    })
}

/// A file whole, or the one range a `Range` header names, under the same
/// deny list as a read.
async fn raw(
    State(files): State<Shared>,
    Extension(caller): Extension<Caller>,
    RawQuery(query): RawQuery,
    headers: HeaderMap,
) -> Answer {
    let (path, _) = files.panel_path(&caller, &Query::of(query.as_deref()), "path")?;
    let size = file_size(&path).await?;
    if caller.view.is_some() && size > VIEW_RAW_BYTES {
        return Err(no(
            ErrorCode::Refused,
            "This file is too large to read whole here.",
        ));
    }
    let range = headers.get(header::RANGE).and_then(|v| v.to_str().ok());
    let mut answer = sessions::ranged_body(&path, size, range)
        .await
        .map_err(|e| No::Failed(e.to_string()))?;
    let kind = toolkit::kinds::media_type_of(&path.to_string_lossy());
    answer
        .headers_mut()
        .insert(header::CONTENT_TYPE, HeaderValue::from_static(kind));
    Ok(answer)
}

/// The search behind the composer's mention menu: paths relative to the
/// target's primary root, its project's folder or else its workspace,
/// answered with that root's handle, so a client never learns an absolute
/// path it did not already hold.
async fn find(State(files): State<Shared>, RawQuery(query): RawQuery) -> Answer {
    let query = Query::of(query.as_deref());
    let (app, agent, project) = target_of(&files, &query)?;
    let root: SessionRoot = match project {
        Some(folder) => project_root(&folder),
        None => files
            .roots
            .roots_for(&app, &agent, &[], &[])
            .into_iter()
            .find(|root| root.kind == RootKind::Workspace)
            .ok_or_else(|| {
                no(
                    ErrorCode::Refused,
                    "this agent has no workspace and no project to search",
                )
            })?,
    };
    let limit = query.get("limit").map_or(FIND_LIMIT, number);
    if limit.fract() != 0.0 || !limit.is_finite() || limit < 1.0 {
        return Err(no(ErrorCode::Invalid, "limit is a positive integer"));
    }
    let q = query.get("q").unwrap_or("").to_string();
    let deny = files.deny_read.clone();
    let found = tokio::task::spawn_blocking(move || {
        let base = Path::new(&root.path);
        let walk = walk_root(base, &deny);
        FoundFiles {
            root: root.handle,
            entries: rank_matches(&walk.entries, &q, base, limit as usize)
                .into_iter()
                .map(|e| FoundEntry {
                    path: e.path,
                    dir: e.dir,
                })
                .collect(),
            truncated: walk.truncated,
        }
    })
    .await
    .map_err(|e| No::Failed(e.to_string()))?;
    ok(found)
}

/// The composer's target as the query names it: `session`, or, before a
/// conversation's first message, `app` and an optional `project`; the app,
/// its agent and the folder of the project it is filed in.
fn target_of(
    files: &Shared,
    query: &Query,
) -> Result<(String, AgentDefinition, Option<String>), No> {
    if let Some(session) = query.given("session") {
        let summary = files
            .store
            .summary(session)
            .map_err(|e| No::Failed(e.to_string()))?
            .ok_or_else(|| no(ErrorCode::NotFound, "no such session"))?;
        let agent = files
            .agents
            .agent_of(&summary.app, &summary.agent)
            .map_err(|words| no(ErrorCode::Refused, words))?;
        let folder = summary
            .project
            .and_then(|id| files.agents.project(&id))
            .map(|p| p.folder);
        return Ok((summary.app, agent.agent, folder));
    }
    let app = query.given("app").ok_or_else(|| {
        no(
            ErrorCode::Invalid,
            "session, or app with an optional project, is required",
        )
    })?;
    let agent = files
        .agents
        .agent_of(app, "agent")
        .map_err(|words| no(ErrorCode::Refused, words))?;
    let folder = match query.given("project") {
        Some(id) => Some(
            files
                .agents
                .project(id)
                .filter(|p| p.app == app)
                .ok_or_else(|| no(ErrorCode::NotFound, "no such project in this app"))?
                .folder,
        ),
        None => None,
    };
    Ok((app.to_string(), agent.agent, folder))
}
