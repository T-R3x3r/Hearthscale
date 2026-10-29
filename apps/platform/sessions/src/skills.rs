//! The skills route: every skill this machine holds, the person's own
//! folder and each enabled app's, those it added while it ran among them,
//! with the names two folders claim and whether each is on; or, for the
//! composer's target, exactly the skills its agent carries. One skill, by
//! its owner and name, is read whole or switched on or off.

use std::collections::HashMap;
use std::path::PathBuf;

use authority::Error;
use authority::http::body_of;
use axum::Router;
use axum::body::Bytes;
use axum::extract::{Path, Query, State};
use axum::routing::get;
use contract::app::AppState;
use contract::harness::{SkillDetail, SkillRow};
use contract::surface::ErrorCode;
use harness::{SkillOrigin, merge_skills, scan_skills};
use ports::agents::Agents;
use serde_json::{Value, json};
use toolkit::files::node_words;

use crate::{Answer, Sessions, Shared, ok};

pub fn routes() -> Router<Shared> {
    Router::new()
        .route("/", get(index))
        .route("/{owner}/{name}", get(read).patch(switch))
}

impl Sessions {
    /// Every skills folder an app's manifest names, once each, and the
    /// folder of the skills it added while it ran.
    fn app_skill_folders(&self, id: &str) -> Vec<PathBuf> {
        let (Some(record), Some(dir)) = (self.catalogue.record(id), self.catalogue.dir_of(id))
        else {
            return Vec::new();
        };
        let manifest = record.manifest;
        let mut folders: Vec<String> = Vec::new();
        let agents = manifest
            .agent
            .iter()
            .chain(manifest.agents.iter().flat_map(|a| a.values()));
        let declared = agents
            .flat_map(|agent| agent.skills.iter().flatten())
            .chain(
                manifest
                    .capabilities
                    .iter()
                    .flat_map(|c| c.skills.iter().flatten()),
            );
        for folder in declared {
            if !folders.contains(&folder.0) {
                folders.push(folder.0.clone());
            }
        }
        folders
            .into_iter()
            .map(|f| dir.join(f))
            .chain([self.harness.app_skills().folder(id)])
            .collect()
    }

    /// Every skill folder's rows, each app's before the person's, as set.
    fn every_skill(&self) -> Vec<Vec<SkillRow>> {
        let mut lists = Vec::new();
        for record in self.catalogue.records() {
            if record.state != AppState::Enabled {
                continue;
            }
            for folder in self.app_skill_folders(&record.id) {
                lists.push(scan_skills(&folder, &SkillOrigin::App(record.id.clone())));
            }
        }
        lists.push(scan_skills(
            &self.data_root.join("skills"),
            &SkillOrigin::User,
        ));
        let switches = self.harness.skill_switches();
        lists
            .into_iter()
            .map(|rows| rows.into_iter().map(|row| switches.mark(row)).collect())
            .collect()
    }

    /// One owner's skill by name, from every skill folder.
    fn skill_of(&self, owner: &str, name: &str) -> Result<SkillRow, Error> {
        self.every_skill()
            .into_iter()
            .flatten()
            .find(|r| r.app.as_deref().unwrap_or("user") == owner && r.name == name)
            .ok_or_else(|| {
                Error::refused(ErrorCode::NotFound, format!("no skill {name} of {owner}"))
            })
    }
}

async fn index(State(s): State<Shared>, Query(query): Query<HashMap<String, String>>) -> Answer {
    let named = |key: &str| query.get(key).filter(|v| !v.is_empty());
    if named("session").is_none() && named("app").is_none() {
        return ok(serde_json::to_value(merge_skills(s.every_skill())).unwrap_or_default());
    }
    // The composer's target: a session, or an app and an optional project
    // before the conversation's first message.
    let (app, agent) = match named("session") {
        Some(session) => {
            let summary = s
                .store
                .summary(session)
                .map_err(|e| s.fault("GET /skills", e))?
                .ok_or_else(|| Error::refused(ErrorCode::NotFound, "no such session"))?;
            let agent = s
                .catalogue
                .agent_of(&summary.app, &summary.agent)
                .map_err(|words| Error::refused(ErrorCode::Refused, words))?;
            (summary.app, agent.agent)
        }
        None => {
            let app = named("app").cloned().unwrap_or_default();
            let agent = s
                .catalogue
                .agent_of(&app, "agent")
                .map_err(|words| Error::refused(ErrorCode::Refused, words))?;
            if let Some(project) = named("project")
                && s.catalogue.project(project).is_none_or(|p| p.app != app)
            {
                return Err(Error::refused(
                    ErrorCode::NotFound,
                    "no such project in this app",
                ));
            }
            (app, agent.agent)
        }
    };
    ok(serde_json::to_value(s.harness.skills_of(&app, &agent)).unwrap_or_default())
}

async fn read(State(s): State<Shared>, Path((owner, name)): Path<(String, String)>) -> Answer {
    let skill = s.skill_of(&owner, &name)?;
    let file = PathBuf::from(&skill.path).join("SKILL.md");
    let text = std::fs::read_to_string(&file)
        .map_err(|e| s.fault("GET /skills", node_words(&e, "open", &file)))?;
    ok(serde_json::to_value(SkillDetail { skill, text }).unwrap_or_default())
}

async fn switch(
    State(s): State<Shared>,
    Path((owner, name)): Path<(String, String)>,
    body: Bytes,
) -> Answer {
    let body = body_of(&body);
    let Some(enabled) = body.get("enabled").and_then(Value::as_bool) else {
        return Err(Error::refused(
            ErrorCode::Invalid,
            "enabled is true or false",
        ));
    };
    s.skill_of(&owner, &name)?;
    s.harness
        .skill_switches()
        .set(&owner, &name, enabled)
        .map_err(|e| s.fault("PATCH /skills", e))?;
    ok(json!({ "ok": true }))
}
