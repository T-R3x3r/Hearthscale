//! `/fs`: a folder's folders and files by name, the head of a file, a
//! whole file or one range of it, and the composer's search of a target's
//! roots.

use std::path::{Component, Path, PathBuf};

use authority::Error;
use authority::principals::Caller;
use axum::extract::{RawQuery, State};
use axum::http::{HeaderMap, HeaderValue, header};
use axum::routing::get;
use axum::{Extension, Router};
use contract::app::AgentDefinition;
use contract::files::{FoundEntry, FoundFiles, FsListing, FsRead};
use contract::schema::{JsNumber, True};
use contract::session::{MountMode, RootKind, SessionRoot};
use contract::surface::ErrorCode;
use harness::{folder_handle, project_root};
use toolkit::js::{locale_compare_base, number};
use toolkit::paths::{is_inside, resolve, same_path};
use toolkit::walk::{best_first, matches, walk_root};

use crate::{Answer, Kind, NOT_A_FILE, Query, Shared, ok, read_refusal, refuse_denied};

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
    .map_err(|e| Error::Failed(e.to_string()))?;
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
async fn file_size(path: &Path) -> Result<u64, Error> {
    let info = tokio::fs::metadata(path)
        .await
        .map_err(|e| read_refusal(&e, Kind::File, "stat", path))?;
    if !info.is_file() {
        return Err(Error::refused(ErrorCode::Invalid, NOT_A_FILE));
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
    let mut head = tokio::task::spawn_blocking({
        let path = path.clone();
        move || -> std::io::Result<Vec<u8>> {
            use std::io::Read;
            let mut head = Vec::with_capacity(HEAD_BYTES + 1);
            std::fs::File::open(&path)?
                .take(HEAD_BYTES as u64 + 1)
                .read_to_end(&mut head)?;
            Ok(head)
        }
    })
    .await
    .map_err(|e| Error::Failed(e.to_string()))?
    .map_err(|e| read_refusal(&e, Kind::File, "open", &path))?;
    let binary = head[..head.len().min(SNIFF_BYTES)].contains(&0);
    let cut = head.len() > HEAD_BYTES;
    head.truncate(HEAD_BYTES);
    ok(FsRead {
        path: path.to_string_lossy().into_owned(),
        size: JsNumber(size as f64),
        binary,
        text: (!binary).then(|| String::from_utf8_lossy(&head).into_owned()),
        cut: (cut && !binary).then_some(True),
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
        return Err(Error::refused(
            ErrorCode::Refused,
            "This file is too large to read whole here.",
        ));
    }
    let range = headers.get(header::RANGE).and_then(|v| v.to_str().ok());
    let mut answer = authority::http::ranged_body(&path, size, range)
        .await
        .map_err(|e| Error::Failed(e.to_string()))?;
    let kind = toolkit::kinds::media_type_of(&path.to_string_lossy());
    answer
        .headers_mut()
        .insert(header::CONTENT_TYPE, HeaderValue::from_static(kind));
    Ok(answer)
}

/// The name a hit of the search gives its root's folder.
fn folder_name(root: &SessionRoot) -> String {
    if root.kind == RootKind::Workspace {
        return "Workspace".into();
    }
    Path::new(&root.path)
        .file_name()
        .map_or_else(|| root.path.clone(), |n| n.to_string_lossy().into_owned())
}

/// The search behind the composer's mention menu, in every folder the
/// target reaches: its project's folder, the folders attached to its
/// conversation, the folders a window names in `folder` that wait to be
/// attached with the first message, and its workspace. A folder reached
/// twice is searched once, and a root inside another is left out of the
/// outer one's walk, so each file is found once, by its nearest root. Each
/// hit names its root by handle and its folder by name, with its path
/// relative to that root, so a client never learns an absolute path it did
/// not already hold.
async fn find(State(files): State<Shared>, RawQuery(query): RawQuery) -> Answer {
    let query = Query::of(query.as_deref());
    let (app, agent, project, attached) = target_of(&files, &query)?;
    let mut roots: Vec<SessionRoot> = project
        .map(|folder| project_root(&folder))
        .into_iter()
        .collect();
    roots.extend(attached.into_iter().filter(|r| r.kind == RootKind::Folder));
    for raw in query.all("folder") {
        let path = resolve(Path::new(raw));
        refuse_denied(&path, files.denied_for(&app), files.data_root())?;
        let path = path.to_string_lossy().into_owned();
        roots.push(SessionRoot {
            handle: folder_handle(&path),
            path,
            mode: MountMode::Read,
            kind: RootKind::Folder,
        });
    }
    roots.extend(
        files
            .roots
            .roots_for(&app, &agent, &[], &[])
            .into_iter()
            .filter(|root| root.kind == RootKind::Workspace),
    );
    let mut kept: Vec<SessionRoot> = Vec::new();
    for root in roots {
        if !kept
            .iter()
            .any(|k| same_path(Path::new(&k.path), Path::new(&root.path)))
        {
            kept.push(root);
        }
    }
    let roots = kept;
    if roots.is_empty() {
        return Err(Error::refused(
            ErrorCode::Refused,
            "this agent has no workspace, project or folder to search",
        ));
    }
    let limit = query.get("limit").map_or(FIND_LIMIT, number);
    if limit.fract() != 0.0 || !limit.is_finite() || limit < 1.0 {
        return Err(Error::refused(
            ErrorCode::Invalid,
            "limit is a positive integer",
        ));
    }
    let q = query.get("q").unwrap_or("").to_string();
    let deny = files.deny_read.clone();
    let found = tokio::task::spawn_blocking(move || {
        let mut truncated = false;
        let mut scored: Vec<(FoundEntry, u8)> = Vec::new();
        for root in &roots {
            let base = Path::new(&root.path);
            let mut skip = deny.clone();
            skip.extend(
                roots
                    .iter()
                    .map(|other| PathBuf::from(&other.path))
                    .filter(|other| is_inside(other, base) && !same_path(other, base)),
            );
            let walk = walk_root(base, &skip);
            truncated |= walk.truncated;
            let folder = folder_name(root);
            scored.extend(
                matches(&walk.entries, &q, base)
                    .into_iter()
                    .map(|(e, score)| {
                        (
                            FoundEntry {
                                root: root.handle.clone(),
                                folder: folder.clone(),
                                path: e.path,
                                dir: e.dir,
                            },
                            score,
                        )
                    }),
            );
        }
        best_first(&mut scored, |e| &e.path);
        FoundFiles {
            entries: scored
                .into_iter()
                .take(limit as usize)
                .map(|(e, _)| e)
                .collect(),
            truncated,
        }
    })
    .await
    .map_err(|e| Error::Failed(e.to_string()))?;
    ok(found)
}

/// The composer's target as the query names it: `session`, or, before a
/// conversation's first message, `app` and an optional `project`; the app,
/// its agent, the folder of the project it is filed in, and the roots
/// attached to its conversation.
fn target_of(
    files: &Shared,
    query: &Query,
) -> Result<(String, AgentDefinition, Option<String>, Vec<SessionRoot>), Error> {
    if let Some(session) = query.given("session") {
        let summary = files
            .store
            .summary(session)
            .map_err(|e| Error::Failed(e.to_string()))?
            .ok_or_else(|| Error::refused(ErrorCode::NotFound, "no such session"))?;
        let agent = files
            .agents
            .agent_of(&summary.app, &summary.agent)
            .map_err(|words| Error::refused(ErrorCode::Refused, words))?;
        let folder = summary
            .project
            .and_then(|id| files.agents.project(&id))
            .map(|p| p.folder);
        return Ok((summary.app, agent.agent, folder, summary.roots));
    }
    let app = query.given("app").ok_or_else(|| {
        Error::refused(
            ErrorCode::Invalid,
            "session, or app with an optional project, is required",
        )
    })?;
    let agent = files
        .agents
        .agent_of(app, "agent")
        .map_err(|words| Error::refused(ErrorCode::Refused, words))?;
    let folder = match query.given("project") {
        Some(id) => Some(
            files
                .agents
                .project(id)
                .filter(|p| p.app == app)
                .ok_or_else(|| Error::refused(ErrorCode::NotFound, "no such project in this app"))?
                .folder,
        ),
        None => None,
    };
    Ok((app.to_string(), agent.agent, folder, Vec::new()))
}
