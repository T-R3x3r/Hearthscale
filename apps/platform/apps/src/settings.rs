//! The apps' settings, `<data>/app-settings.json`: the values the person
//! set for the settings each app's manifest declares, kept by the platform
//! and never by the app. A setting the person has not set holds its
//! manifest default. A kept value that the manifest no longer declares, or
//! whose schema it no longer fits, is not a value of the app, and the
//! app's next change drops it. A change that moves a value is framed as
//! `settings.changed`. Changes are written one after another, and a file
//! that does not parse stops the boot with its path.

use std::fs;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard};

use authority::principals::Refusal;
use contract::app::{SettingDeclaration, SettingsDeclaration};
use contract::events::{PlatformEvent, SettingValue, SettingValues};
use contract::schema::JsNumber;
use contract::surface::ErrorCode;
use indexmap::IndexMap;
use serde_json::{Map, Value};
use toolkit::files::atomic_write;
use toolkit::js;
use toolkit::schemas::schema_problem;

use crate::catalogue::Catalogue;

pub struct AppSettings {
    file: PathBuf,
    catalogue: Arc<Catalogue>,
    emit: Box<dyn Fn(PlatformEvent) + Send + Sync>,
    /// The values the person set, by app and setting; held while a change
    /// is written, so changes are written one after another.
    kept: Mutex<IndexMap<String, Map<String, Value>>>,
}

fn is_value(value: &Value) -> bool {
    matches!(
        value,
        Value::String(_) | Value::Number(_) | Value::Bool(_) | Value::Array(_)
    )
}

/// A setting's schema as JSON, for the checks of a value against it.
fn schema_of(setting: &SettingDeclaration) -> Map<String, Value> {
    match serde_json::to_value(setting) {
        Ok(Value::Object(schema)) => schema,
        _ => Map::new(),
    }
}

/// A setting's default as a value.
fn default_of(setting: &SettingDeclaration) -> Value {
    match setting {
        SettingDeclaration::Boolean(s) => Value::Bool(s.default),
        SettingDeclaration::String(s) => Value::String(s.default.clone()),
        SettingDeclaration::Number(s) => serde_json::to_value(s.default).unwrap_or(Value::Null),
        SettingDeclaration::Integer(s) => Value::from(s.default),
        SettingDeclaration::Array(s) => Value::from(s.default.clone()),
    }
}

fn setting_value(value: &Value) -> SettingValue {
    match value {
        Value::String(text) => SettingValue::Text(text.clone()),
        Value::Bool(flag) => SettingValue::Flag(*flag),
        Value::Array(entries) => SettingValue::List(
            entries
                .iter()
                .filter_map(|entry| entry.as_str().map(str::to_owned))
                .collect(),
        ),
        other => SettingValue::Number(JsNumber(other.as_f64().unwrap_or(0.0))),
    }
}

impl AppSettings {
    /// Reads the file; one that does not parse, or holds anything but
    /// values by app, stops the boot with its path.
    pub fn load(
        file: PathBuf,
        catalogue: Arc<Catalogue>,
        emit: Box<dyn Fn(PlatformEvent) + Send + Sync>,
    ) -> Result<AppSettings, String> {
        let mut kept = IndexMap::new();
        if file.exists() {
            let text = fs::read_to_string(&file).map_err(|e| format!("{}: {e}", file.display()))?;
            let parsed: Value = serde_json::from_str(&text)
                .map_err(|e| format!("{} does not parse: {e}", file.display()))?;
            let Value::Object(apps) = parsed else {
                return Err(format!("{} holds no settings by app", file.display()));
            };
            for (app, values) in apps {
                match values {
                    Value::Object(values) if values.values().all(is_value) => {
                        kept.insert(app, values);
                    }
                    _ => {
                        return Err(format!(
                            "{}: \"{app}\" holds no setting values",
                            file.display()
                        ));
                    }
                }
            }
        }
        Ok(AppSettings {
            file,
            catalogue,
            emit,
            kept: Mutex::new(kept),
        })
    }

    fn kept(&self) -> MutexGuard<'_, IndexMap<String, Map<String, Value>>> {
        self.kept.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// The settings an app declares, or the refusal of an app that is not
    /// installed or declares none.
    fn declared(&self, app: &str) -> Result<(String, SettingsDeclaration), Refusal> {
        let manifest = self
            .catalogue
            .manifest(app)
            .ok_or_else(|| Refusal::new(ErrorCode::NotFound, format!("no app \"{app}\"")))?;
        let settings = manifest.settings.ok_or_else(|| {
            Refusal::new(
                ErrorCode::NotFound,
                format!("{} declares no settings", manifest.name),
            )
        })?;
        Ok((manifest.name, settings))
    }

    /// Every setting an app declares, with the value the person set or its
    /// default.
    pub fn values(&self, app: &str) -> Result<Map<String, Value>, Refusal> {
        let (_, settings) = self.declared(app)?;
        Ok(current(self.kept().get(app), &settings))
    }

    /// Changes the settings a patch names and answers every setting's
    /// value. A name the app does not declare, or a value its schema
    /// refuses, refuses the whole patch.
    pub fn set(&self, app: &str, body: &Value) -> Result<Map<String, Value>, Refusal> {
        let (name, settings) = self.declared(app)?;
        let Some(Value::Object(set)) = body.as_object().and_then(|b| b.get("set")) else {
            return Err(Refusal::new(
                ErrorCode::Invalid,
                "the body is { set: { <setting>: <value> } }",
            ));
        };
        let properties = &settings.schema.properties;
        for (key, value) in set {
            let Some(property) = properties.get(key) else {
                return Err(Refusal::new(
                    ErrorCode::Invalid,
                    format!("{name} declares no setting \"{key}\""),
                ));
            };
            if let Some(problem) = schema_problem(
                &schema_of(property),
                value,
                &format!("the value of \"{key}\""),
            ) {
                return Err(Refusal::new(ErrorCode::Invalid, problem));
            }
        }
        let mut kept = self.kept();
        let before = current(kept.get(app), &settings);
        let held = kept.get(app).cloned().unwrap_or_default();
        let mut next_values = Map::new();
        for (key, property) in properties {
            let value = set.get(key).or_else(|| held.get(key));
            if let Some(value) = value
                && is_value(value)
                && schema_problem(&schema_of(property), value, "the input").is_none()
            {
                next_values.insert(key.clone(), value.clone());
            }
        }
        let mut next = kept.clone();
        next.insert(app.to_string(), next_values);
        self.save(&next)
            .map_err(|e| Refusal::new(ErrorCode::Refused, e))?;
        *kept = next;
        let values = current(kept.get(app), &settings);
        drop(kept);
        if js::stringify(&Value::Object(values.clone())) != js::stringify(&Value::Object(before)) {
            (self.emit)(PlatformEvent::SettingsChanged {
                app: app.to_string(),
                values: SettingValues(
                    values
                        .iter()
                        .map(|(k, v)| (k.clone(), setting_value(v)))
                        .collect(),
                ),
            });
        }
        Ok(values)
    }

    /// Drops what the person set for an app, with the rest it left
    /// behind.
    pub fn forget(&self, app: &str) -> Result<(), String> {
        let mut kept = self.kept();
        if !kept.contains_key(app) {
            return Ok(());
        }
        let mut next = kept.clone();
        next.shift_remove(app);
        self.save(&next)?;
        *kept = next;
        Ok(())
    }

    fn save(&self, state: &IndexMap<String, Map<String, Value>>) -> Result<(), String> {
        let all: Map<String, Value> = js::ordered(
            state
                .iter()
                .map(|(app, values)| (app.clone(), Value::Object(values.clone()))),
        )
        .into_iter()
        .collect();
        let text = js::stringify_pretty(&Value::Object(all)) + "\n";
        atomic_write(&self.file, text.as_bytes())
            .map_err(|e| format!("{}: {e}", self.file.display()))
    }
}

/// Every setting's value: the one the person set where it still fits, else
/// the default.
fn current(
    kept: Option<&Map<String, Value>>,
    settings: &SettingsDeclaration,
) -> Map<String, Value> {
    let mut values = Map::new();
    for (key, property) in &settings.schema.properties {
        let value = kept
            .and_then(|k| k.get(key))
            .filter(|v| schema_problem(&schema_of(property), v, "the input").is_none())
            .cloned()
            .unwrap_or_else(|| default_of(property));
        values.insert(key.clone(), value);
    }
    values
}
