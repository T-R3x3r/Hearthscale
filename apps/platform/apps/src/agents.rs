//! The catalogue as the agent harness reads it: an app's agents, its
//! manifest and its folder, and the skill folders apps offer each other.

use std::path::PathBuf;

use contract::app::{AppState, Manifest};
use ports::agents::{AgentOf, Agents, Project};

use crate::catalogue::Catalogue;
use crate::manifest::is_plugin;

impl Agents for Catalogue {
    fn agent_of(&self, app: &str, agent: &str) -> Result<AgentOf, String> {
        Catalogue::agent_of(self, app, agent).map(|pinned| AgentOf {
            agent: pinned.agent,
            version: pinned.version,
            revision: pinned.revision,
        })
    }

    fn manifest(&self, app: &str) -> Option<Manifest> {
        self.record(app).map(|record| record.manifest)
    }

    fn dir(&self, app: &str) -> Option<PathBuf> {
        self.dir_of(app)
    }

    fn offered_skills(&self, app: &str) -> Vec<(String, PathBuf)> {
        let mut offered = Vec::new();
        for record in self.records() {
            if record.id == app || record.state != AppState::Enabled {
                continue;
            }
            if is_plugin(&record.manifest) && !record.attached_to.iter().any(|a| a == app) {
                continue;
            }
            let Some(dir) = self.dir_of(&record.id) else {
                continue;
            };
            let folders = record
                .manifest
                .capabilities
                .as_ref()
                .and_then(|c| c.skills.as_ref());
            for folder in folders.into_iter().flatten() {
                offered.push((record.id.clone(), dir.join(&folder.0)));
            }
        }
        offered
    }

    fn project(&self, _id: &str) -> Option<Project> {
        None
    }
}
