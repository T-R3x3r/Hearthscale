//! The session routes: create, list, read, the events a surface posts into
//! a session, the folders and files attached to it, the leaf, the filing,
//! the fork, the harness view and the delete. Session ids are UUIDs minted
//! by the store; anything else in `:id` never reaches it.

use std::collections::HashMap;
use std::path::Path;

use authority::Error;
use authority::http::body_of;
use authority::principals::Caller;
use axum::body::{Body, Bytes};
use axum::extract::{DefaultBodyLimit, Path as RouteId, Query, State};
use axum::http::{StatusCode, header};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Extension, Json, Router};
use contract::app::Reasoning;
use contract::asset::{AssetOwner, AssetOwnerKind};
use contract::authority::AuthorityAct;
use contract::events::PlatformEvent;
use contract::models::EffectiveModel;
use contract::principal::{Origin, PrincipalRef};
use contract::schema::JsNumber;
use contract::session::{
    AgentPart, AgentStop, ConversationImport, EntryBody, ImportedRole, MentionItem, MountMode,
    PostedMessage, RootKind, SessionRoot, UserPart,
};
use contract::session::{ChipSlot, Session, SessionRecord};
use contract::surface::ErrorCode;
use harness::{Posted, file_root, folder_root, is_absolute, resolve_in, writable_holder};
use ports::CancellationToken;
use ports::policy::Target;
use ports::sessions::{AppendOptions, CreateOptions};
use serde::Deserialize;
use serde_json::{Value, json};
use store::index::SpawnedBy;
use store::sessions::SessionStore;
use toolkit::js;
use toolkit::paths::resolve;

use crate::{Answer, Sessions, Shared, ok};
use store::disk::{STORAGE_FLOOR_BYTES, free_bytes};

/// The most one imported conversation may carry: as much as the largest
/// export a client reads, whose conversations are each at most as long as
/// the export itself.
const IMPORT_MAX: usize = 512 * 1024 * 1024;

pub fn routes() -> Router<Shared> {
    Router::new()
        .route("/", post(create).get(list).delete(delete_all))
        .route(
            "/import",
            post(import).layer(DefaultBodyLimit::max(IMPORT_MAX)),
        )
        .route("/{id}", get(read).patch(patch).delete(delete_one))
        .route("/{id}/entries", get(entries))
        .route("/{id}/reply", get(reply))
        .route("/{id}/cells/{cell}/stop", post(stop_cell))
        .route("/{id}/processes/{process}/stop", post(stop_process))
        .route("/{id}/events", post(events))
        .route("/{id}/compact", post(compact))
        .route("/{id}/harness", get(harness_view))
        .route("/{id}/fork", post(fork))
        .route("/{id}/roots", post(roots))
        .route("/{id}/files", post(files))
        .route("/{id}/leaf", post(leaf))
}

/// The session a route names; the routes a view reaches also answer
/// under its prefix, whose own parameter is beside it.
#[derive(Deserialize)]
struct Named {
    id: String,
}

/// A session id is a UUID; anything else names no session.
fn checked(id: &str) -> Result<(), Error> {
    let shaped = id.len() == 36
        && id.char_indices().all(|(i, c)| match i {
            8 | 13 | 18 | 23 => c == '-',
            _ => c.is_ascii_hexdigit(),
        });
    if shaped {
        Ok(())
    } else {
        Err(Error::refused(ErrorCode::NotFound, "no such session"))
    }
}

fn as_user(by: &PrincipalRef, fsync: bool) -> AppendOptions {
    AppendOptions {
        by: by.clone(),
        origin: Origin::User,
        fsync,
    }
}

/// An append by a caller: the person on a window, or an app's view.
fn by_caller(caller: &Caller) -> AppendOptions {
    AppendOptions {
        by: caller.principal.clone(),
        origin: caller.origin(),
        fsync: false,
    }
}

/// A mentioned item, as a part carries it, or none when it is not one.
fn mention_item_of(value: Option<&Value>) -> Option<MentionItem> {
    let value = value?.as_object()?;
    let text = |key: &str| value.get(key).and_then(Value::as_str);
    let uri = text("uri").filter(|u| !u.is_empty())?;
    let name = text("name").filter(|n| !n.is_empty())?;
    let optional = |key: &str| match value.get(key) {
        None => Some(None),
        Some(Value::String(s)) => Some(Some(s.clone()).filter(|s| !s.is_empty())),
        Some(_) => None,
    };
    Some(MentionItem {
        uri: uri.to_string(),
        name: name.to_string(),
        title: optional("title")?,
        mime_type: optional("mimeType")?,
    })
}

impl Sessions {
    /// A session as the routes answer it: with its agent's name and the
    /// card its next turn runs on.
    fn present(&self, record: SessionRecord) -> Value {
        let manifest = self.catalogue.record(&record.app).map(|r| r.manifest);
        let agent_name = match &manifest {
            None => record.app.clone(),
            Some(manifest) => {
                let agent = if record.agent == "agent" {
                    manifest.agent.as_ref()
                } else {
                    manifest.agents.as_ref().and_then(|a| a.get(&record.agent))
                };
                agent.map_or_else(|| manifest.name.clone(), |a| a.name.clone())
            }
        };
        let effective = match self.catalogue.agent_of(&record.app, &record.agent) {
            Err(reason) => EffectiveModel::Refused { card: (), reason },
            Ok(pinned) => {
                self.models
                    .effective(&record.app, &pinned.agent, record.model.as_deref())
            }
        };
        serde_json::to_value(Session {
            record,
            agent_name,
            effective,
        })
        .unwrap_or_default()
    }

    fn present_id(&self, id: &str) -> Result<Value, Error> {
        let record = self
            .store
            .summary(id)
            .map_err(|e| self.fault("GET /sessions", e))?
            .ok_or_else(|| Error::refused(ErrorCode::NotFound, "no such session"))?;
        Ok(self.present(record))
    }

    /// The session a route names.
    pub(crate) fn own(&self, id: &str) -> Result<SessionRecord, Error> {
        checked(id)?;
        self.store
            .summary(id)
            .map_err(|e| self.fault("/sessions", e))?
            .ok_or_else(|| Error::refused(ErrorCode::NotFound, "no such session"))
    }

    /// The session a route names, which a view reaches only for its own
    /// app.
    fn own_for(&self, caller: &Caller, id: &str) -> Result<SessionRecord, Error> {
        let summary = self.own(id)?;
        caller.own_app(&summary.app)?;
        Ok(summary)
    }

    /// The chips the calling window holds that ride the message it sends
    /// to a session: every chip aimed at no slot, and those aimed at the
    /// slot the message is sent from.
    fn chips_for(
        &self,
        caller: &Caller,
        session: &str,
        slot: Option<&ChipSlot>,
    ) -> Result<Vec<UserPart>, Error> {
        self.contexts
            .take(&caller.attachment.id, session, slot)
            .map_err(Error::Failed)
    }

    /// The parts of a posted message, checked: text, attachments the
    /// session holds a reference to, the files and skills it names, and
    /// the items it mentions from installed apps that declare `mentions`.
    fn check_parts(&self, value: Option<&Value>, session: &str) -> Result<Vec<UserPart>, Error> {
        let Some(Value::Array(items)) =
            value.filter(|v| v.as_array().is_some_and(|a| !a.is_empty()))
        else {
            return Err(Error::refused(ErrorCode::Invalid, "parts is required"));
        };
        let mut parts = Vec::new();
        for part in items {
            let kind = part.get("kind").and_then(Value::as_str);
            let text = |key: &str| part.get(key).and_then(Value::as_str);
            if kind == Some("mention") {
                let app = part.get("app");
                let declares = app
                    .and_then(Value::as_str)
                    .and_then(|a| self.catalogue.record(a))
                    .is_some_and(|r| r.manifest.mentions.is_some());
                if !declares {
                    return Err(Error::refused(
                        ErrorCode::Invalid,
                        match app.and_then(Value::as_str) {
                            Some(named) => format!("\"{named}\" is no installed app with mentions"),
                            None => "a mention names no app".to_string(),
                        },
                    ));
                }
                let Some(item) = mention_item_of(part.get("item")) else {
                    return Err(Error::refused(
                        ErrorCode::Invalid,
                        "a mentioned item is { uri, name, title?, mimeType? }",
                    ));
                };
                parts.push(UserPart::Mention {
                    app: text("app").unwrap_or_default().to_string(),
                    item,
                });
                continue;
            }
            if kind == Some("text")
                && let Some(words) = text("text")
            {
                parts.push(UserPart::Text {
                    text: words.to_string(),
                });
                continue;
            }
            if kind == Some("asset")
                && let (Some(asset), Some(name)) =
                    (text("asset"), text("name").filter(|n| !n.is_empty()))
            {
                let owner = AssetOwner {
                    kind: AssetOwnerKind::Session,
                    id: session.to_string(),
                };
                let held = self.assets.get(asset).ok().flatten();
                let ours = self.assets.held(asset, &owner).unwrap_or(false);
                let Some(held) = held.filter(|_| ours) else {
                    return Err(Error::refused(
                        ErrorCode::Invalid,
                        format!("this session holds no attachment {asset}"),
                    ));
                };
                parts.push(UserPart::Asset {
                    asset: asset.to_string(),
                    name: name.to_string(),
                    media_type: held.media_type,
                });
                continue;
            }
            if kind == Some("file")
                && let (Some(root), Some(path)) = (text("root"), text("path"))
            {
                parts.push(UserPart::File {
                    root: root.to_string(),
                    path: path.to_string(),
                });
                continue;
            }
            if kind == Some("skill")
                && let Some(name) = text("name").filter(|n| !n.is_empty())
            {
                parts.push(UserPart::Skill {
                    name: name.to_string(),
                });
                continue;
            }
            return Err(Error::refused(
                ErrorCode::Invalid,
                "a part is { kind: \"text\", text }, { kind: \"asset\", asset, name }, { kind: \"file\", root, path }, { kind: \"skill\", name } or { kind: \"mention\", app, item }",
            ));
        }
        let something = parts
            .iter()
            .any(|p| !matches!(p, UserPart::Text { text } if js::trim(text).is_empty()));
        if !something {
            return Err(Error::refused(
                ErrorCode::Invalid,
                "the message has no text, no attachment, no file and no skill",
            ));
        }
        Ok(parts)
    }

    /// The files and skills a message names, checked against what the
    /// session reaches now: a file or a folder that exists inside one of its
    /// roots, by a path relative to the root, and a skill its agent carries.
    fn check_named(&self, id: &str, parts: &[UserPart]) -> Result<(), Error> {
        if !parts
            .iter()
            .any(|p| matches!(p, UserPart::File { .. } | UserPart::Skill { .. }))
        {
            return Ok(());
        }
        let (roots, skills) = self
            .harness
            .reach_of(id)
            .map_err(|words| Error::refused(ErrorCode::Refused, words))?;
        for part in parts {
            if let UserPart::Skill { name } = part
                && !skills.iter().any(|s| &s.name == name)
            {
                return Err(Error::refused(
                    ErrorCode::Invalid,
                    format!("this conversation's agent carries no skill \"{name}\""),
                ));
            }
            let UserPart::File { root, path } = part else {
                continue;
            };
            if is_absolute(path) || path.starts_with('~') {
                return Err(Error::refused(
                    ErrorCode::Invalid,
                    format!("the path of a file is relative to its root: {path}"),
                ));
            }
            match resolve_in(&roots, root, path) {
                Target::Refused(words) => return Err(Error::refused(ErrorCode::Invalid, words)),
                Target::Inside { path: found, .. } if std::fs::metadata(&found).is_ok() => {}
                _ => {
                    return Err(Error::refused(
                        ErrorCode::Invalid,
                        format!("nothing is at {path} in the root {root}"),
                    ));
                }
            }
        }
        Ok(())
    }

    /// Adds a root to the session's attached roots, durably, as the
    /// person's act; one with the same handle is replaced. The fence is
    /// given the root ahead of the session's next command.
    fn attach(
        &self,
        id: &str,
        attached: &[SessionRoot],
        root: SessionRoot,
        by: &PrincipalRef,
    ) -> Result<(), Error> {
        let mut roots: Vec<SessionRoot> = attached
            .iter()
            .filter(|r| r.handle != root.handle)
            .cloned()
            .collect();
        let path = root.path.clone();
        roots.push(root);
        let entry = self
            .store
            .append(
                id,
                EntryBody::SessionRoots { attached: roots },
                as_user(by, true),
            )
            .map_err(|e| self.fault("/sessions roots", e))?;
        self.emit(PlatformEvent::Entry {
            entry: Box::new(entry),
        });
        self.authority
            .append(
                by.clone(),
                AuthorityAct::RootAttached {
                    session: id.to_string(),
                    path,
                },
            )
            .map_err(|e| self.fault("/sessions roots", e))?;
        self.emit(PlatformEvent::SessionChanged {
            session: id.to_string(),
        });
        Ok(())
    }

    /// A project a session of this app's agent is filed in, checked.
    fn check_project(
        &self,
        project: Option<&Value>,
        app: &str,
        agent: &str,
    ) -> Result<String, Error> {
        let Some(project) = project.and_then(Value::as_str).filter(|p| !p.is_empty()) else {
            return Err(Error::refused(
                ErrorCode::Invalid,
                "project names one of the app’s projects",
            ));
        };
        let projects = self.catalogue.projects();
        match projects.file_refusal(project, app, agent) {
            None => Ok(project.to_string()),
            Some(words) if projects.get(project).is_some_and(|p| p.app == app) => {
                Err(Error::refused(ErrorCode::Invalid, words))
            }
            Some(words) => Err(Error::refused(ErrorCode::NotFound, words)),
        }
    }

    /// Deletes a session, the helpers it started, the grants its tree held
    /// and what violations allowed it in the fence.
    async fn remove_session(&self, id: &str, by: &PrincipalRef) -> Result<(), Error> {
        let route = "DELETE /sessions";
        let mut doomed = vec![id.to_string()];
        doomed.extend(
            self.store
                .helpers(id)
                .map_err(|e| self.fault(route, e))?
                .into_iter()
                .map(|s| s.id),
        );
        for session in doomed {
            self.harness.stop(&session).await;
            self.harness.forget(&session).await;
            // Only the app that holds the conversation, and the one that
            // started it, hear that it is gone.
            let summary = self
                .store
                .summary(&session)
                .map_err(|e| self.fault(route, e))?;
            let mut told: Vec<String> = Vec::new();
            for holder in summary.into_iter().flat_map(|s| {
                let starter = match s.started_by {
                    Some(PrincipalRef::App { id }) => Some(id),
                    _ => None,
                };
                [Some(s.app), starter]
            }) {
                if let Some(holder) = holder.filter(|h| !told.contains(h)) {
                    told.push(holder);
                }
            }
            self.store
                .delete(&session)
                .map_err(|e| self.fault(route, e))?;
            self.assets
                .release_all(&AssetOwner {
                    kind: AssetOwnerKind::Session,
                    id: session.clone(),
                })
                .map_err(|e| self.fault(route, e))?;
            self.emit(PlatformEvent::SessionDeleted {
                id: session.clone(),
            });
            for holder in &told {
                self.hosts
                    .event(holder, "session.deleted", json!({ "id": session }));
            }
        }
        let dropped = self
            .grants
            .drop_session(id)
            .map_err(|e| self.fault(route, format!("{e:?}")))?;
        for grant in &dropped {
            self.authority
                .append(
                    by.clone(),
                    AuthorityAct::GrantRevoked {
                        grant: grant.clone(),
                    },
                )
                .map_err(|e| self.fault(route, e))?;
        }
        if !dropped.is_empty() {
            self.emit(PlatformEvent::GrantChanged);
        }
        self.fence.forget(&format!("session:{id}"));
        Ok(())
    }
}

fn status(code: StatusCode, value: Value) -> Answer {
    Ok((code, Json(value)).into_response())
}

async fn create(
    State(s): State<Shared>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Answer {
    let body = body_of(&body);
    let Some(app) = body
        .get("app")
        .and_then(Value::as_str)
        .filter(|a| !a.is_empty())
    else {
        return Err(Error::refused(ErrorCode::Invalid, "app is required"));
    };
    caller.own_app(app)?;
    let agent_key = match body.get("agent") {
        None => "agent".to_string(),
        Some(Value::String(a)) if !a.is_empty() => a.clone(),
        Some(_) => {
            return Err(Error::refused(
                ErrorCode::Invalid,
                "agent names one of the app’s agents",
            ));
        }
    };
    let project = match body.get("project") {
        None => None,
        named => Some(s.check_project(named, app, &agent_key)?),
    };
    let agent = s
        .catalogue
        .agent_of(app, &agent_key)
        .map_err(|words| Error::refused(ErrorCode::Refused, words))?;
    let by = caller.principal.clone();
    let origin = caller.origin();
    let id = s
        .store
        .create(CreateOptions {
            app: app.to_string(),
            app_version: agent.version,
            agent: agent_key,
            project,
            started_by: None,
            forked_from: None,
            spawned_by: None,
            authority_session: None,
            by: by.clone(),
            origin,
        })
        .map_err(|e| s.fault("POST /sessions", e))?;
    // The files and skills a message names are checked against the new
    // session's reach; a refused message takes the session with it.
    let mut parts = None;
    if let Some(message) = body.get("message") {
        let checked = s
            .check_parts(message.get("parts"), &id)
            .and_then(|p| s.check_named(&id, &p).map(|()| p));
        match checked {
            Ok(p) => parts = Some(p),
            Err(refusal) => {
                s.remove_session(&id, &by).await?;
                return Err(refusal);
            }
        }
    }
    if let Some(title) = body
        .get("title")
        .and_then(Value::as_str)
        .filter(|t| !js::trim(t).is_empty())
    {
        let entry = s
            .store
            .append(
                &id,
                EntryBody::SessionTitle {
                    title: js::slice(js::trim(title), 0, 200),
                },
                by_caller(&caller),
            )
            .map_err(|e| s.fault("POST /sessions", e))?;
        s.emit(PlatformEvent::Entry {
            entry: Box::new(entry),
        });
    }
    s.emit(PlatformEvent::SessionChanged {
        session: id.clone(),
    });
    if let Some(mut parts) = parts {
        parts.extend(s.chips_for(&caller, &id, None)?);
        s.harness
            .post(&id, PostedMessage { parts, by, origin })
            .map_err(Error::Failed)?;
    }
    status(StatusCode::CREATED, s.present_id(&id)?)
}

/// A conversation another AI app kept, written as a conversation of an
/// app's agent: its title, then each message as the person's or the
/// agent's, one under the other. The replies carry no turn of their own,
/// as a fork's copied turns do not.
async fn import(
    State(s): State<Shared>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Answer {
    let imported: ConversationImport = serde_json::from_slice(&body)
        .map_err(|e| Error::refused(ErrorCode::Invalid, e.to_string()))?;
    caller.own_app(&imported.app)?;
    let messages = &imported.messages;
    if messages.first().map(|m| m.role) != Some(ImportedRole::User) {
        return Err(Error::refused(
            ErrorCode::Invalid,
            "an imported conversation starts with the person's message",
        ));
    }
    if messages.windows(2).any(|pair| pair[0].role == pair[1].role) {
        return Err(Error::refused(
            ErrorCode::Invalid,
            "the person's messages and the replies take turns",
        ));
    }
    if messages.iter().any(|m| js::trim(&m.text).is_empty()) {
        return Err(Error::refused(
            ErrorCode::Invalid,
            "every imported message holds words",
        ));
    }
    let agent = s
        .catalogue
        .agent_of(&imported.app, "agent")
        .map_err(|words| Error::refused(ErrorCode::Refused, words))?;
    above_floor(&s.data_root)?;
    let id = s
        .store
        .create(CreateOptions {
            app: imported.app.clone(),
            app_version: agent.version,
            agent: "agent".to_string(),
            project: None,
            started_by: None,
            forked_from: None,
            spawned_by: None,
            authority_session: None,
            by: caller.principal.clone(),
            origin: caller.origin(),
        })
        .map_err(|e| s.fault("POST /sessions/import", e))?;
    if let Err(e) = write_import(&s, &caller, &id, &imported) {
        if let Err(gone) = s.store.delete(&id) {
            s.fault("POST /sessions/import", gone);
        }
        return Err(e);
    }
    s.emit(PlatformEvent::SessionChanged {
        session: id.clone(),
    });
    status(StatusCode::CREATED, s.present_id(&id)?)
}

/// Appends the title and the messages of an import to the conversation
/// made for it.
fn write_import(
    s: &Shared,
    caller: &Caller,
    id: &str,
    imported: &ConversationImport,
) -> Result<(), Error> {
    let write = |body: EntryBody| {
        s.store
            .append(id, body, by_caller(caller))
            .map_err(|e| s.fault("POST /sessions/import", e))
    };
    if !js::trim(&imported.title).is_empty() {
        write(EntryBody::SessionTitle {
            title: js::slice(js::trim(&imported.title), 0, 200),
        })?;
    }
    let mut parent = None;
    for (n, message) in imported.messages.iter().enumerate() {
        let body = match message.role {
            ImportedRole::User => EntryBody::UserMessage {
                parent: parent.clone(),
                parts: vec![UserPart::Text {
                    text: message.text.clone(),
                }],
            },
            ImportedRole::Assistant => EntryBody::AgentMessage {
                parent: parent.clone(),
                turn: format!("import-{n}"),
                parts: vec![AgentPart::Text {
                    text: message.text.clone(),
                    reasoning: None,
                }],
                tool_calls: None,
                usage: None,
                stop: AgentStop::EndTurn,
                model: message
                    .model
                    .clone()
                    .unwrap_or_else(|| imported.source.clone()),
                provider: imported.source.clone(),
                error: None,
                first_token_ms: None,
                retries: None,
                dropped: None,
            },
        };
        parent = Some(write(body)?.id);
    }
    Ok(())
}

/// Refuses a write that adds to the conversations while the disk is below
/// the free-space floor.
fn above_floor(data_root: &Path) -> Result<(), Error> {
    if free_bytes(data_root) < STORAGE_FLOOR_BYTES {
        return Err(Error::refused(
            ErrorCode::StorageFull,
            "the disk is below the 500 MB free-space floor",
        ));
    }
    Ok(())
}

async fn list(
    State(s): State<Shared>,
    Extension(caller): Extension<Caller>,
    Query(query): Query<HashMap<String, String>>,
) -> Answer {
    let spawned_by = match query.get("spawnedBy") {
        None => SpawnedBy::None,
        Some(parent) if parent.is_empty() => SpawnedBy::Any,
        Some(parent) => SpawnedBy::Parent(parent.clone()),
    };
    let listed = s
        .store
        .list(&store::index::ListOptions {
            app: match &caller.view {
                Some(view) => Some(view.app.clone()),
                None => query.get("app").filter(|a| !a.is_empty()).cloned(),
            },
            archived: query.get("archived").map(String::as_str) == Some("true"),
            spawned_by,
        })
        .map_err(|e| s.fault("GET /sessions", e))?;
    ok(Value::Array(
        listed.into_iter().map(|record| s.present(record)).collect(),
    ))
}

async fn delete_all(
    State(s): State<Shared>,
    Extension(caller): Extension<Caller>,
    Query(query): Query<HashMap<String, String>>,
) -> Answer {
    let Some(app) = query.get("app").filter(|a| !a.is_empty()) else {
        return Err(Error::refused(ErrorCode::Invalid, "app is required"));
    };
    let doomed = s
        .store
        .list_all(Some(app.clone()), SpawnedBy::None)
        .map_err(|e| s.fault("DELETE /sessions", e))?;
    for row in &doomed {
        s.remove_session(&row.id, &caller.principal).await?;
    }
    ok(json!({ "deleted": doomed.len() }))
}

async fn read(State(s): State<Shared>, RouteId(id): RouteId<String>) -> Answer {
    let record = s.own(&id)?;
    ok(s.present(record))
}

// The transcript, one JSON entry per line; `?path=leaf` narrows to the
// current branch.
async fn entries(
    State(s): State<Shared>,
    Extension(caller): Extension<Caller>,
    RouteId(Named { id }): RouteId<Named>,
    Query(query): Query<HashMap<String, String>>,
) -> Answer {
    s.own_for(&caller, &id)?;
    // A window that reads a session runs its surface commands as the
    // window's own chat would.
    s.surface.note_reader(&id, &caller.attachment);
    let entries = if query.get("path").map(String::as_str) == Some("leaf") {
        s.store
            .leaf_path(&id)
            .map_err(|e| s.fault("GET /sessions/entries", e))?
    } else {
        s.store
            .entries(&id)
            .map_err(|e| s.fault("GET /sessions/entries", e))?
            .ok_or_else(|| Error::refused(ErrorCode::NotFound, "no such session"))?
    };
    let mut lines = String::new();
    for entry in entries {
        lines.push_str(&serde_json::to_string(&entry).unwrap_or_default());
        lines.push('\n');
    }
    Ok(Response::builder()
        .header(header::CONTENT_TYPE, "application/x-ndjson")
        .body(Body::from(lines))
        .unwrap_or_default())
}

/// The words of the reply the session's turn is writing, as far as they
/// were kept; null while none is being written.
async fn reply(
    State(s): State<Shared>,
    Extension(caller): Extension<Caller>,
    RouteId(Named { id }): RouteId<Named>,
) -> Answer {
    s.own_for(&caller, &id)?;
    let reply = s
        .store
        .reply(&id)
        .map_err(|e| s.fault("GET /sessions/reply", e))?;
    ok(serde_json::to_value(reply).unwrap_or_default())
}

/// Stops one command that runs in the background, from its row.
async fn stop_cell(
    State(s): State<Shared>,
    RouteId((id, cell)): RouteId<(String, String)>,
) -> Answer {
    s.own(&id)?;
    let number = js::number(&cell);
    let stopped =
        number >= 0.0 && number.fract() == 0.0 && s.harness.stop_program_row(&id, number as u64);
    if !stopped {
        return Err(Error::refused(
            ErrorCode::NotFound,
            "no such program runs in this conversation",
        ));
    }
    ok(json!({ "stopped": true }))
}

async fn stop_process(
    State(s): State<Shared>,
    RouteId((id, process)): RouteId<(String, String)>,
) -> Answer {
    s.own(&id)?;
    let number = js::number(&process);
    let stopped = number >= 0.0
        && number.fract() == 0.0
        && s.harness.stop_command_row(&id, number as u64).await;
    if !stopped {
        return Err(Error::refused(
            ErrorCode::NotFound,
            "no such command runs in this conversation",
        ));
    }
    ok(json!({ "stopped": true }))
}

async fn events(
    State(s): State<Shared>,
    Extension(caller): Extension<Caller>,
    RouteId(Named { id }): RouteId<Named>,
    body: Bytes,
) -> Answer {
    let summary = s.own_for(&caller, &id)?;
    let event = body_of(&body);
    let by = caller.principal.clone();
    let origin = caller.origin();
    match event.get("type").and_then(Value::as_str) {
        Some("user.interrupt") => {
            let interrupted = s.harness.interrupt(&id);
            // The Stop of a conversation stops its helpers' running turns
            // too.
            let helpers = s
                .store
                .helpers(&id)
                .map_err(|e| s.fault("POST /sessions/events", e))?
                .into_iter()
                .filter(|h| s.harness.interrupt(&h.id))
                .count();
            let programs = s.harness.stop_programs(&id, "stopped by the person");
            // A turn that failed with its end unwritten ends here as well.
            let turn = interrupted
                || s.harness.end_failed(&id).map_err(|e| {
                    Error::refused(
                        ErrorCode::Unavailable,
                        format!(
                            "The failed reply could not be ended: this conversation could not be saved ({e}). Press Stop again once Hearthscale can save to the data folder."
                        ),
                    )
                })?;
            if !turn && helpers == 0 && programs == 0 {
                return Err(Error::refused(ErrorCode::Invalid, "nothing is running"));
            }
            ok(json!({ "interrupted": true }))
        }
        Some("user.message") => {
            let parts = s.check_parts(event.get("parts"), &id)?;
            s.check_named(&id, &parts)?;
            s.catalogue
                .agent_of(&summary.app, &summary.agent)
                .map_err(|words| Error::refused(ErrorCode::Refused, words))?;
            above_floor(&s.data_root)?;
            if s.store.frozen(&id) {
                return Err(Error::refused(
                    ErrorCode::StorageFull,
                    store::Error::Frozen.to_string(),
                ));
            }
            if !s.harness.is_running(&id)
                && let Some(expected) = event.get("expectedLeaf")
            {
                let leaf = s
                    .store
                    .leaf(&id)
                    .map_err(|e| s.fault("POST /sessions/events", e))?;
                let current = leaf.clone().map_or(Value::Null, Value::String);
                if *expected != current {
                    return status(
                        StatusCode::CONFLICT,
                        json!({ "error": "stale-leaf", "message": "the branch moved", "leaf": current }),
                    );
                }
            }
            // The chips the window holds ride the message it sends.
            let slot =
                match event.get("slot") {
                    None | Some(Value::Null) => None,
                    Some(slot) => Some(serde_json::from_value::<ChipSlot>(slot.clone()).map_err(
                        |_| Error::refused(ErrorCode::Invalid, "slot is { instance, id }"),
                    )?),
                };
            let mut parts = parts;
            parts.extend(s.chips_for(&caller, &id, slot.as_ref())?);
            let posted = s
                .harness
                .post(&id, PostedMessage { parts, by, origin })
                .map_err(Error::Failed)?;
            s.surface.note_message(&id, &caller.attachment);
            s.emit(PlatformEvent::SessionChanged {
                session: id.clone(),
            });
            let outcome = if posted == Posted::Started {
                "started"
            } else {
                "queued"
            };
            status(StatusCode::ACCEPTED, json!({ outcome: true }))
        }
        _ => Err(Error::refused(
            ErrorCode::Invalid,
            "the event is user.message or user.interrupt",
        )),
    }
}

// A fold now, on the person's request, with an optional focus for the
// summariser; the answer says whether it folded, and the fold or its
// failure arrives as an entry too.
async fn compact(State(s): State<Shared>, RouteId(id): RouteId<String>, body: Bytes) -> Answer {
    s.own(&id)?;
    let body = body_of(&body);
    let focus = match body.get("focus") {
        None => None,
        Some(Value::String(focus)) => Some(js::slice(focus, 0, 500)),
        Some(_) => return Err(Error::refused(ErrorCode::Invalid, "focus is text")),
    };
    let signal = CancellationToken::new();
    let _hung_up = signal.clone().drop_guard();
    let result = s
        .harness
        .compact(&id, focus.as_deref(), &signal)
        .await
        .map_err(|e| s.fault("POST /sessions/compact", e))?
        .ok_or_else(|| Error::refused(ErrorCode::TurnRunning, "a turn is running"))?;
    if result.folded() {
        s.emit(PlatformEvent::SessionChanged {
            session: id.clone(),
        });
    }
    ok(serde_json::to_value(result).unwrap_or_default())
}

// The prompt as the next turn will send it: every layer's text and cost,
// the tool costs, the prefix hash and the context estimate.
async fn harness_view(State(s): State<Shared>, RouteId(id): RouteId<String>) -> Answer {
    s.own(&id)?;
    let view = s
        .harness
        .harness_view(&id)
        .await
        .map_err(|words| Error::refused(ErrorCode::Refused, words))?;
    ok(serde_json::to_value(view).unwrap_or_default())
}

// The fork carries the folders and files attached to the session, so the
// files its messages name still resolve.
async fn fork(
    State(s): State<Shared>,
    Extension(caller): Extension<Caller>,
    RouteId(Named { id }): RouteId<Named>,
    body: Bytes,
) -> Answer {
    s.own_for(&caller, &id)?;
    let body = body_of(&body);
    let leaf = match body.get("leaf") {
        None => None,
        Some(Value::String(leaf)) if !leaf.is_empty() => Some(leaf.clone()),
        Some(_) => return Err(Error::refused(ErrorCode::Invalid, "leaf names an entry")),
    };
    let forked = crate::fork::fork_session(&s, &id, leaf.as_deref(), &caller.principal)
        .map_err(|words| Error::refused(ErrorCode::Invalid, words))?;
    let attached = s
        .store
        .summary(&forked)
        .map_err(|e| s.fault("POST /sessions/fork", e))?
        .map(|r| r.roots)
        .unwrap_or_default();
    for root in attached {
        s.authority
            .append(
                caller.principal.clone(),
                AuthorityAct::RootAttached {
                    session: forked.clone(),
                    path: root.path,
                },
            )
            .map_err(|e| s.fault("POST /sessions/fork", e))?;
    }
    s.emit(PlatformEvent::SessionChanged {
        session: forked.clone(),
    });
    status(StatusCode::CREATED, s.present_id(&forked)?)
}

// A folder the person picked joins the session's roots; the picker was the
// consent, so no card is raised. The data root, a deny-read folder and a
// path that leaves itself through a link are refused.
async fn roots(
    State(s): State<Shared>,
    Extension(caller): Extension<Caller>,
    RouteId(id): RouteId<String>,
    body: Bytes,
) -> Answer {
    checked(&id)?;
    let state = s
        .store
        .with_session(&id, |state| state.roots.clone())
        .map_err(|e| s.fault("POST /sessions/roots", e))?
        .ok_or_else(|| Error::refused(ErrorCode::NotFound, "no such session"))?;
    let body = body_of(&body);
    let Some(raw) = body
        .get("path")
        .and_then(Value::as_str)
        .filter(|p| !js::trim(p).is_empty())
    else {
        return Err(Error::refused(ErrorCode::Invalid, "path is required"));
    };
    let mode = match body.get("mode").and_then(Value::as_str) {
        Some("read") => MountMode::Read,
        Some("read-write") => MountMode::ReadWrite,
        _ => {
            return Err(Error::refused(
                ErrorCode::Invalid,
                "mode is read or read-write",
            ));
        }
    };
    let path = resolve(Path::new(raw)).to_string_lossy().into_owned();
    if !std::fs::metadata(&path).is_ok_and(|m| m.is_dir()) {
        return Err(Error::refused(
            ErrorCode::Invalid,
            format!("{path} is not a folder"),
        ));
    }
    if let Some(refusal) = s.grants.file_refusal(&path) {
        return Err(Error::refused(ErrorCode::Refused, refusal));
    }
    s.attach(&id, &state, folder_root(path, mode), &caller.principal)?;
    ok(s.present_id(&id)?)
}

// A file the person chose in the shell, answered as the part a message
// names it by: inside a read-write root of the session, that root and the
// path in it; anywhere else, a root of its own that holds this one file,
// read and write. The choice was the consent, so no card is raised; a file
// a grant may not cover is refused.
async fn files(
    State(s): State<Shared>,
    Extension(caller): Extension<Caller>,
    RouteId(id): RouteId<String>,
    body: Bytes,
) -> Answer {
    s.own(&id)?;
    let attached = s
        .store
        .with_session(&id, |state| state.roots.clone())
        .map_err(|e| s.fault("POST /sessions/files", e))?
        .ok_or_else(|| Error::refused(ErrorCode::NotFound, "no such session"))?;
    let body = body_of(&body);
    let Some(raw) = body
        .get("path")
        .and_then(Value::as_str)
        .filter(|p| is_absolute(p))
    else {
        return Err(Error::refused(
            ErrorCode::Invalid,
            "path is the absolute path of a file",
        ));
    };
    let resolved = resolve(Path::new(raw));
    let path = resolved.to_string_lossy().into_owned();
    let Ok(info) = std::fs::metadata(&resolved) else {
        return Err(Error::refused(
            ErrorCode::Invalid,
            format!("{path} does not exist"),
        ));
    };
    if info.is_dir() {
        return Err(Error::refused(
            ErrorCode::Invalid,
            format!("{path} is a folder; a folder is attached to the conversation as a root"),
        ));
    }
    let (reach, _) = s
        .harness
        .reach_of(&id)
        .map_err(|words| Error::refused(ErrorCode::Refused, words))?;
    let within = writable_holder(&reach, &resolved);
    let name_of = |p: &str| {
        Path::new(p)
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default()
    };
    let (root, inside) = match within {
        Some(root) if root.kind != RootKind::File => (
            root.handle.clone(),
            toolkit::walk::relative_to(Path::new(&root.path), &resolved),
        ),
        Some(root) => (root.handle.clone(), name_of(&root.path)),
        None => {
            if let Some(refusal) = s.grants.file_refusal(&path) {
                return Err(Error::refused(ErrorCode::Refused, refusal));
            }
            let root = file_root(path.clone());
            let handle = root.handle.clone();
            s.attach(&id, &attached, root, &caller.principal)?;
            (handle, name_of(&path))
        }
    };
    ok(json!({ "kind": "file", "root": root, "path": inside }))
}

async fn leaf(
    State(s): State<Shared>,
    Extension(caller): Extension<Caller>,
    RouteId(id): RouteId<String>,
    body: Bytes,
) -> Answer {
    s.own(&id)?;
    if s.harness.is_running(&id) {
        return Err(Error::refused(ErrorCode::TurnRunning, "a turn is running"));
    }
    let body = body_of(&body);
    let to = match body.get("to") {
        Some(Value::Null) => None,
        Some(Value::String(to)) => Some(to.clone()),
        _ => {
            return Err(Error::refused(
                ErrorCode::Invalid,
                "to is an entry id or null",
            ));
        }
    };
    let current = s
        .store
        .leaf(&id)
        .map_err(|e| s.fault("POST /sessions/leaf", e))?;
    let current = current.map_or(Value::Null, Value::String);
    if let Some(expected) = body.get("expectedLeaf")
        && *expected != current
    {
        return status(
            StatusCode::CONFLICT,
            json!({ "error": "stale-leaf", "message": "the branch moved", "leaf": current }),
        );
    }
    if let Some(to) = &to
        && !s
            .store
            .entry_exists(&id, to)
            .map_err(|e| s.fault("POST /sessions/leaf", e))?
    {
        return Err(Error::refused(ErrorCode::NotFound, "no such entry"));
    }
    let entry = s
        .store
        .append(
            &id,
            EntryBody::SessionLeaf { to: to.clone() },
            as_user(&caller.principal, false),
        )
        .map_err(|e| s.fault("POST /sessions/leaf", e))?;
    s.emit(PlatformEvent::Entry {
        entry: Box::new(entry),
    });
    s.emit(PlatformEvent::SessionChanged {
        session: id.clone(),
    });
    ok(json!({ "leaf": to }))
}

/// Clears a place that left the index from every conversation that keeps
/// its searches to it, helpers included; each then searches every place.
pub fn forget_place(
    store: &SessionStore,
    emit: &dyn Fn(PlatformEvent),
    place: &str,
) -> Result<(), String> {
    for spawned_by in [SpawnedBy::None, SpawnedBy::Any] {
        let keeping = store
            .list_all(None, spawned_by)
            .map_err(|e| e.to_string())?
            .into_iter()
            .filter(|session| session.place.as_deref() == Some(place));
        for session in keeping {
            let entry = store
                .append(
                    &session.id,
                    EntryBody::SessionSettings {
                        model: None,
                        reasoning: None,
                        place: Some(None),
                    },
                    AppendOptions {
                        by: PrincipalRef::Core,
                        origin: Origin::Core,
                        fsync: false,
                    },
                )
                .map_err(|e| e.to_string())?;
            emit(PlatformEvent::Entry {
                entry: Box::new(entry),
            });
        }
    }
    Ok(())
}

// A title appends a title entry; any filing field appends one complete
// filing entry over the current values; a model, a level or a place
// appends one settings entry.
async fn patch(
    State(s): State<Shared>,
    Extension(caller): Extension<Caller>,
    RouteId(Named { id }): RouteId<Named>,
    body: Bytes,
) -> Answer {
    let route = "PATCH /sessions";
    let summary = s.own_for(&caller, &id)?;
    let body = body_of(&body);
    let settings = ["model", "reasoning", "place"];
    if settings.iter().any(|k| body.get(*k).is_some()) && caller.view.is_some() {
        return Err(Error::refused(
            ErrorCode::Scope,
            "a surface alone sets the model, the thinking level and the search place of a conversation",
        ));
    }
    let filing = ["project", "pinned", "archived", "rank"]
        .iter()
        .any(|k| body.get(*k).is_some());
    let title = body.get("title");
    let model = body.get("model");
    let reasoning = body.get("reasoning");
    let place = body.get("place");
    if title.is_none() && model.is_none() && reasoning.is_none() && place.is_none() && !filing {
        return Err(Error::refused(ErrorCode::Invalid, "nothing to change"));
    }
    // Every field is checked before any is written, so a refused patch
    // changes nothing.
    let title = match title {
        None => None,
        Some(Value::String(t)) if !js::trim(t).is_empty() => Some(js::slice(js::trim(t), 0, 200)),
        Some(_) => {
            return Err(Error::refused(
                ErrorCode::Invalid,
                "title is a non-empty string",
            ));
        }
    };
    let model = match model {
        None => None,
        Some(Value::Null) => Some(None),
        Some(Value::String(m)) if s.models.lists(m) => Some(Some(m.clone())),
        Some(other) => {
            return Err(Error::refused(
                ErrorCode::Invalid,
                format!("no model \"{}\" in the catalogue", js::string_of(other)),
            ));
        }
    };
    let reasoning = match reasoning {
        None => None,
        Some(Value::Null) => Some(None),
        Some(level) => match serde_json::from_value::<Reasoning>(level.clone()) {
            Ok(level) => Some(Some(level)),
            Err(_) => {
                return Err(Error::refused(
                    ErrorCode::Invalid,
                    "reasoning is none, low, medium, high or max",
                ));
            }
        },
    };
    let place = match place {
        None => None,
        Some(Value::Null) => Some(None),
        Some(Value::String(id)) if s.index.places().iter().any(|held| held.id == *id) => {
            Some(Some(id.clone()))
        }
        Some(other) => {
            return Err(Error::refused(
                ErrorCode::Invalid,
                format!("no place \"{}\" is in the index", js::string_of(other)),
            ));
        }
    };
    let mut filed = None;
    if filing {
        let project = match body.get("project") {
            None => summary
                .project
                .clone()
                .map(Value::String)
                .unwrap_or(Value::Null),
            Some(p) => p.clone(),
        };
        let pinned = body
            .get("pinned")
            .cloned()
            .unwrap_or(Value::Bool(summary.pinned));
        let archived = body
            .get("archived")
            .cloned()
            .unwrap_or(Value::Bool(summary.archived));
        let rank = body
            .get("rank")
            .cloned()
            .unwrap_or_else(|| json!(summary.rank.0));
        let typed = (
            match &project {
                Value::Null => Some(None),
                Value::String(p) => Some(Some(p.clone())),
                _ => None,
            },
            pinned.as_bool(),
            archived.as_bool(),
            rank.as_f64().filter(|r| r.is_finite()),
        );
        let (Some(project), Some(pinned), Some(archived), Some(rank)) = typed else {
            return Err(Error::refused(
                ErrorCode::Invalid,
                "project, pinned, archived or rank has the wrong type",
            ));
        };
        if body.get("project").is_some()
            && let Some(project) = &project
        {
            s.check_project(
                Some(&Value::String(project.clone())),
                &summary.app,
                &summary.agent,
            )?;
        }
        filed = Some((project, pinned, archived, rank));
    }
    if let Some(title) = title {
        let entry = s
            .store
            .append(&id, EntryBody::SessionTitle { title }, by_caller(&caller))
            .map_err(|e| s.fault(route, e))?;
        s.emit(PlatformEvent::Entry {
            entry: Box::new(entry),
        });
    }
    if model.is_some() || reasoning.is_some() || place.is_some() {
        let entry = s
            .store
            .append(
                &id,
                EntryBody::SessionSettings {
                    model,
                    reasoning,
                    place,
                },
                by_caller(&caller),
            )
            .map_err(|e| s.fault(route, e))?;
        s.emit(PlatformEvent::Entry {
            entry: Box::new(entry),
        });
    }
    if let Some((project, pinned, archived, rank)) = filed {
        let entry = s
            .store
            .append(
                &id,
                EntryBody::SessionFiling {
                    project,
                    pinned,
                    archived,
                    rank: JsNumber(rank),
                },
                by_caller(&caller),
            )
            .map_err(|e| s.fault(route, e))?;
        s.emit(PlatformEvent::Entry {
            entry: Box::new(entry),
        });
        // The helpers a session started follow it into the archive and out.
        if archived != summary.archived {
            for helper in s.store.helpers(&id).map_err(|e| s.fault(route, e))? {
                if helper.archived == archived {
                    continue;
                }
                let entry = s
                    .store
                    .append(
                        &helper.id,
                        EntryBody::SessionFiling {
                            project: helper.project.clone(),
                            pinned: helper.pinned,
                            archived,
                            rank: helper.rank,
                        },
                        by_caller(&caller),
                    )
                    .map_err(|e| s.fault(route, e))?;
                s.emit(PlatformEvent::Entry {
                    entry: Box::new(entry),
                });
                s.emit(PlatformEvent::SessionChanged {
                    session: helper.id.clone(),
                });
            }
        }
    }
    s.emit(PlatformEvent::SessionChanged {
        session: id.clone(),
    });
    ok(s.present_id(&id)?)
}

async fn delete_one(
    State(s): State<Shared>,
    Extension(caller): Extension<Caller>,
    RouteId(Named { id }): RouteId<Named>,
) -> Answer {
    s.own_for(&caller, &id)?;
    s.remove_session(&id, &caller.principal).await?;
    ok(json!({ "deleted": true }))
}
