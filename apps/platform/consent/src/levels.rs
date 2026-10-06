//! The levels as the windows read and set them. Auto reviews on the
//! utility role, so it is unavailable only while no model resolves for
//! it; a change of that is a change of the levels the windows show.

use std::sync::{Arc, Mutex};

use authority::levels::LevelStore;
use authority::log::AuthorityLog;
use authority::principals::Refusal;
use contract::app::Manifest;
use contract::authority::{AuthorityAct, PermissionLevel};
use contract::consent::LevelState;
use contract::events::PlatformEvent;
use contract::principal::PrincipalRef;
use contract::surface::ErrorCode;

use crate::asks::Emit;

/// The manifest of an installed app.
pub type Manifests = Box<dyn Fn(&str) -> Option<Manifest> + Send + Sync>;

pub struct LevelsOptions {
    pub store: Arc<LevelStore>,
    pub authority: Arc<AuthorityLog>,
    pub emit: Emit,
    /// Why no model resolves for the utility role, in words; none while
    /// one does.
    pub utility: Box<dyn Fn() -> Option<String> + Send + Sync>,
    pub manifest: Manifests,
}

pub struct Levels {
    options: LevelsOptions,
    /// Auto's availability as the windows were last told it.
    auto_unavailable: Mutex<Option<String>>,
}

/// The words a level is named by.
pub fn label(level: PermissionLevel) -> &'static str {
    match level {
        PermissionLevel::Manual => "Supervised",
        PermissionLevel::Auto => "Auto",
        PermissionLevel::Skip => "Full access",
        PermissionLevel::Bypass => "Bypass all permissions",
    }
}

impl Levels {
    pub fn new(options: LevelsOptions) -> Arc<Levels> {
        let auto_unavailable = Mutex::new((options.utility)());
        Arc::new(Levels {
            options,
            auto_unavailable,
        })
    }

    pub fn state(&self) -> LevelState {
        let levels = self.options.store.get();
        LevelState {
            global: levels.global,
            apps: levels.apps,
            auto_unavailable: (self.options.utility)(),
        }
    }

    /// A provider changed: the windows hear of it when Auto's
    /// availability moved.
    pub fn provider_changed(&self) {
        let now = (self.options.utility)();
        let mut told = self
            .auto_unavailable
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        if *told == now {
            return;
        }
        *told = now;
        drop(told);
        (self.options.emit)(PlatformEvent::LevelChanged);
    }

    /// One assignment by a surface: the global level, or one app's own,
    /// which `None` clears so the app follows the global level again.
    pub fn set(
        &self,
        app: Option<&str>,
        level: Option<PermissionLevel>,
        by: PrincipalRef,
    ) -> Result<LevelState, authority::Error> {
        if let (Some(app), Some(_)) = (app, level) {
            let Some(manifest) = (self.options.manifest)(app) else {
                return Err(Refusal::new(ErrorCode::NotFound, format!("no app \"{app}\"")).into());
            };
            if manifest.agent.is_none() {
                return Err(Refusal::new(
                    ErrorCode::Refused,
                    format!("{} has no agent, so it has no level", manifest.name),
                )
                .into());
            }
        }
        self.options.store.set(app, level)?;
        self.options
            .authority
            .append(
                by,
                AuthorityAct::LevelSet {
                    app: app.map(String::from),
                    level,
                    label: level.map_or("Follow the global level", label).into(),
                },
            )
            .map_err(|e| authority::Error::Failed(e.to_string()))?;
        (self.options.emit)(PlatformEvent::LevelChanged);
        Ok(self.state())
    }
}
