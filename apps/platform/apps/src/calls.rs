//! The calls a window makes of the apps' tools outside any conversation:
//! a call by name with an app as the caller, and the calls the shell makes
//! of an app's own tools for the app's screens, a quick action of its rail
//! button, a button of its settings, the list of a setting's picker and the
//! search behind the composer's `@` list. Each is on the dispatcher's one
//! path with its consent; the shell's calls name a tool by the manifest's
//! own field, and each but the list, which no press starts, is the person's
//! act.

use std::sync::Arc;

use authority::principals::Refusal;
use contract::app::{Manifest, ToolVisibility};
use contract::catalogue::{AppCallResult, MentionGroup};
use contract::principal::Origin;
use contract::session::{MentionItem, Structured};
use contract::surface::ErrorCode;
use harness::{Harness, Settled};
use ports::policy::Activation;
use ports::{CancellationToken, Log, LogLevel};
use serde_json::{Map, Value};

use crate::catalogue::Catalogue;
use crate::mcp::Mcp;
use crate::package::tool_fact;

pub struct AppCalls {
    pub catalogue: Arc<Catalogue>,
    pub harness: Arc<Harness>,
    pub mcp: Arc<dyn Mcp>,
    pub log: Arc<dyn Log>,
}

/// The consent fact a person's click on one of an app's own screens calls
/// a tool inside: a tool only the app's screens may call runs inside its
/// tool fact, and a tool of the app's bundled MCP server inside the
/// environment fact that server runs under. `bundled` says whether a
/// bundled server of the app serves the tool.
pub fn screen_fact(manifest: &Manifest, tool: &str, bundled: bool) -> Option<String> {
    let declared = manifest
        .tools
        .iter()
        .flatten()
        .find(|t| t.name == tool)
        .filter(|t| {
            t.visibility
                .as_ref()
                .is_some_and(|v| !v.contains(&ToolVisibility::Model))
        });
    match declared {
        Some(declared) => Some(tool_fact(declared)),
        None => manifest
            .environment
            .as_ref()
            .filter(|_| bundled)
            .map(|environment| format!("environment:{}", environment.kind.as_str())),
    }
}

/// A value as a mention item, with its fields alone; none for a value
/// that is not one.
fn mention_item(value: &Value) -> Option<MentionItem> {
    let object = value.as_object()?;
    let uri = object.get("uri")?.as_str().filter(|u| !u.is_empty())?;
    let name = object.get("name")?.as_str().filter(|n| !n.is_empty())?;
    let text = |key: &str| -> Result<Option<String>, ()> {
        match object.get(key) {
            None => Ok(None),
            Some(Value::String(s)) => Ok(Some(s.clone()).filter(|s| !s.is_empty())),
            Some(_) => Err(()),
        }
    };
    Some(MentionItem {
        uri: uri.to_string(),
        name: name.to_string(),
        title: text("title").ok()?,
        mime_type: text("mimeType").ok()?,
    })
}

/// A settled call as the window reads it, or its refusal in its own words.
fn answer_of(settled: Settled) -> Result<AppCallResult, Refusal> {
    if settled.is_error {
        return Err(Refusal::new(ErrorCode::Refused, settled.words()));
    }
    Ok(AppCallResult {
        content: settled.content,
        structured: settled.structured,
        view: settled.view,
    })
}

/// The items of a mention tool's structured result, or what a result that
/// is not a `MentionResult` lacks.
fn items_of(structured: Option<&Structured>) -> Result<Vec<MentionItem>, String> {
    let Some(Value::Array(items)) = structured.and_then(|s| s.0.get("items")) else {
        return Err("the result has no \"items\" list".into());
    };
    items
        .iter()
        .enumerate()
        .map(|(i, value)| {
            mention_item(value)
                .ok_or_else(|| format!("item {i} is no {{ uri, name, title?, mimeType? }}"))
        })
        .collect()
}

impl AppCalls {
    /// Runs one of an app's tools as the person's act, labelled by the
    /// control that started it: one its backend declares, or one an MCP
    /// server of the app serves under that name; refused while the app
    /// cannot run, or while the tool cannot be called. A consent fact
    /// `given` that the person accepted for the app lets the call run at
    /// every level.
    pub async fn call(
        &self,
        app: &str,
        tool: &str,
        input: Map<String, Value>,
        label: &str,
        given: Option<String>,
    ) -> Result<Settled, Refusal> {
        if let Some(refused) = self.catalogue.runnable(app) {
            return Err(Refusal::new(ErrorCode::Refused, refused));
        }
        let manifest = self
            .catalogue
            .manifest(app)
            .ok_or_else(|| Refusal::new(ErrorCode::NotFound, format!("no app \"{app}\"")))?;
        let mut invocation = self
            .harness
            .root(app, Origin::Surface, CancellationToken::new());
        invocation.activation = Some(Activation {
            label: Some(label.to_string()),
        });
        invocation.pressed = true;
        let accepted = self
            .catalogue
            .record(app)
            .and_then(|r| r.facts)
            .unwrap_or_default();
        invocation.given = given.filter(|g| accepted.contains(g));
        if let Some(own) = self
            .catalogue
            .own_tools(app)
            .into_iter()
            .find(|t| t.definition.name == tool)
        {
            return Ok(self.harness.call_remote(&invocation, own, input).await);
        }
        let name = format!("{app}_{tool}");
        match self.harness.source_of(&invocation, &name) {
            Err(words) => Err(Refusal::new(ErrorCode::Unavailable, words)),
            Ok(source) if source.as_deref() != Some(app) => Err(Refusal::new(
                ErrorCode::NotFound,
                format!("{} offers no tool \"{tool}\"", manifest.name),
            )),
            Ok(_) => Ok(self.harness.call_named(&invocation, &name, input).await),
        }
    }

    /// A call's answer to the window, or its refusal in its own words. The
    /// press is on a screen of the app's own, so the call runs inside the
    /// consent fact that covers such a click.
    pub async fn answer(
        &self,
        app: &str,
        tool: &str,
        input: Map<String, Value>,
        label: &str,
    ) -> Result<AppCallResult, Refusal> {
        let given = self
            .catalogue
            .manifest(app)
            .and_then(|m| screen_fact(&m, tool, self.mcp.bundles(app, tool)));
        answer_of(self.call(app, tool, input, label, given).await?)
    }

    /// The button of an app's settings that calls a tool, with `{}`.
    pub async fn settings_tool(&self, app: &str, tool: &str) -> Result<AppCallResult, Refusal> {
        let manifest = self.catalogue.manifest(app);
        let button = manifest.as_ref().and_then(|m| {
            m.settings
                .as_ref()?
                .layout
                .iter()
                .flatten()
                .flat_map(|g| &g.items)
                .find_map(|item| match item {
                    contract::app::SettingsItem::Tool { tool: t, title, .. } if t == tool => {
                        Some(title.clone())
                    }
                    contract::app::SettingsItem::Property {
                        actions: Some(actions),
                        ..
                    } => actions
                        .iter()
                        .find(|action| action.tool == tool)
                        .map(|action| action.title.clone()),
                    _ => None,
                })
        });
        let (Some(_), Some(title)) = (&manifest, button) else {
            let name = manifest.map_or_else(|| app.to_string(), |m| m.name);
            return Err(Refusal::new(
                ErrorCode::NotFound,
                format!("{name} has no settings button for {tool}"),
            ));
        };
        self.answer(app, tool, Map::new(), &title).await
    }

    /// The values a setting's picker offers, from the tool the manifest
    /// names, with `{}`. The page asks when it opens and when the pointer
    /// reaches the picker, so the call carries no press, no activation and
    /// no consent fact, and the manifest check keeps the tool from changing
    /// anything or reaching out.
    pub async fn setting_options(
        &self,
        app: &str,
        setting: &str,
    ) -> Result<AppCallResult, Refusal> {
        if let Some(refused) = self.catalogue.runnable(app) {
            return Err(Refusal::new(ErrorCode::Refused, refused));
        }
        let manifest = self
            .catalogue
            .manifest(app)
            .ok_or_else(|| Refusal::new(ErrorCode::NotFound, format!("no app \"{app}\"")))?;
        let tool = manifest
            .settings
            .as_ref()
            .and_then(|settings| settings.schema.properties.get(setting))
            .and_then(|declared| match declared {
                contract::app::SettingDeclaration::String(string) => string.options_from.as_ref(),
                _ => None,
            })
            .and_then(|tool| {
                self.catalogue
                    .own_tools(app)
                    .into_iter()
                    .find(|own| own.definition.name == *tool)
            })
            .ok_or_else(|| {
                Refusal::new(
                    ErrorCode::NotFound,
                    format!("{} has no list for the setting {setting}", manifest.name),
                )
            })?;
        let invocation = self
            .harness
            .root(app, Origin::Surface, CancellationToken::new());
        answer_of(
            self.harness
                .call_remote(&invocation, tool, Map::new())
                .await,
        )
    }

    /// What an app recommends among a search's models, from the tool its manifest
    /// names for the kind. It runs as a setting's list does, with no press and no
    /// consent fact, and the manifest check keeps the tool from changing anything or
    /// reaching out.
    pub async fn recommended_models(
        &self,
        app: &str,
        kind: &str,
        input: Map<String, Value>,
    ) -> Result<AppCallResult, Refusal> {
        if let Some(refused) = self.catalogue.runnable(app) {
            return Err(Refusal::new(ErrorCode::Refused, refused));
        }
        let manifest = self
            .catalogue
            .manifest(app)
            .ok_or_else(|| Refusal::new(ErrorCode::NotFound, format!("no app \"{app}\"")))?;
        let tool = manifest
            .models
            .iter()
            .flatten()
            .find(|(named, _)| named.as_str() == kind)
            .and_then(|(_, need)| need.recommend.as_ref())
            .and_then(|tool| {
                self.catalogue
                    .own_tools(app)
                    .into_iter()
                    .find(|own| own.definition.name == *tool)
            })
            .ok_or_else(|| {
                Refusal::new(
                    ErrorCode::NotFound,
                    format!("{} recommends no {kind} model", manifest.name),
                )
            })?;
        let invocation = self
            .harness
            .root(app, Origin::Surface, CancellationToken::new());
        answer_of(self.harness.call_remote(&invocation, tool, input).await)
    }

    /// The quick action at a place on the app's rail surface, with the
    /// arguments the manifest gives it.
    pub async fn quick_action(&self, app: &str, index: &str) -> Result<AppCallResult, Refusal> {
        let manifest = self
            .catalogue
            .manifest(app)
            .ok_or_else(|| Refusal::new(ErrorCode::NotFound, format!("no app \"{app}\"")))?;
        let rail = manifest.surfaces.iter().flatten().find(|s| {
            let placements = match s {
                contract::app::SurfaceDeclaration::View(v) => &v.placements,
                contract::app::SurfaceDeclaration::Web(w) => &w.placements,
            };
            placements.contains(&contract::app::Placement::Rail)
        });
        let action = (!index.is_empty() && index.bytes().all(|b| b.is_ascii_digit()))
            .then(|| index.parse::<usize>().ok())
            .flatten()
            .and_then(|at| rail.and_then(|r| r.quick_actions().get(at)).cloned());
        let Some(action) = action else {
            return Err(Refusal::new(
                ErrorCode::NotFound,
                format!("{} has no quick action {index}", manifest.name),
            ));
        };
        self.answer(
            app,
            &action.tool,
            action.args.unwrap_or_default(),
            &action.title,
        )
        .await
    }

    /// The composer's `@` list: every app that may run and declares
    /// `mentions` is asked for its items with the words typed after `@`,
    /// all at once, inside its accepted fact `mentions:<tool>`, as the
    /// person's act. An app whose search fails or answers no
    /// `MentionResult` has no group, and the log keeps why.
    pub async fn mentions(&self, query: &str) -> Vec<MentionGroup> {
        let searched: Vec<(String, String)> = self
            .catalogue
            .records()
            .into_iter()
            .filter(|r| self.catalogue.runnable(&r.id).is_none())
            .filter_map(|r| r.manifest.mentions.map(|m| (r.id, m.tool)))
            .collect();
        let asks = searched.iter().map(|(app, tool)| async move {
            let mut input = Map::new();
            input.insert("query".into(), Value::String(query.to_string()));
            let given = Some(format!("mentions:{tool}"));
            let found = match self
                .call(app, tool, input, &format!("@{query}"), given)
                .await
            {
                Err(refusal) => Err(refusal.message),
                Ok(settled) if settled.is_error => Err(settled.words()),
                Ok(settled) => items_of(settled.structured.as_ref()),
            };
            match found {
                Ok(items) => Some(MentionGroup {
                    app: app.clone(),
                    items,
                }),
                Err(e) => {
                    self.log.write(
                        &format!("app:{app}"),
                        LogLevel::Warn,
                        &format!("the mention search failed: {e}"),
                    );
                    None
                }
            }
        });
        futures_util::future::join_all(asks)
            .await
            .into_iter()
            .flatten()
            .collect()
    }

    /// A call from a window with an app as the caller, outside any
    /// conversation; a failed call is refused with its words.
    pub async fn capability(
        &self,
        app: &str,
        name: &str,
        input: Map<String, Value>,
    ) -> Result<Value, Refusal> {
        let invocation = self
            .harness
            .root(app, Origin::Surface, CancellationToken::new());
        let settled = self.harness.call_named(&invocation, name, input).await;
        if settled.is_error {
            return Err(Refusal::new(ErrorCode::Refused, settled.words()));
        }
        let mut answer = Map::new();
        answer.insert(
            "content".into(),
            serde_json::to_value(&settled.content).unwrap_or(Value::Null),
        );
        if let Some(structured) = settled.structured {
            answer.insert("structured".into(), Value::Object(structured.0));
        }
        Ok(Value::Object(answer))
    }
}
