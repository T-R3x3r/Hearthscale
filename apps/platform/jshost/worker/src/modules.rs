//! The modules of a bundled MCP server as the worker loads them. The
//! daemon resolves every specifier as Node does and answers the module's
//! path under `/app` or `/home`, its format and, the first time, its
//! source; the worker itself reads no file. An ES module loads as it is.
//! A CommonJS module loads through the prelude's `require`, behind an ES
//! module whose default export is its `module.exports` and whose named
//! exports are the names a light lexer finds it assigning. A built-in is
//! the prelude's own module of that name.

use std::cell::RefCell;
use std::collections::HashMap;
use std::rc::Rc;
use std::sync::LazyLock;

use deno_core::{
    ModuleLoadOptions, ModuleLoadReferrer, ModuleLoadResponse, ModuleLoader, ModuleResolveResponse,
    ModuleSource, ModuleSourceCode, ModuleSpecifier, ModuleType, OpState, ResolutionKind, op2,
};
use deno_error::JsErrorBox;
use regex::Regex;
use serde::Deserialize;
use serde_json::json;

use crate::isolate::Link;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Format {
    Esm,
    Cjs,
    Json,
    Builtin,
}

impl Format {
    fn name(self) -> &'static str {
        match self {
            Format::Esm => "esm",
            Format::Cjs => "cjs",
            Format::Json => "json",
            Format::Builtin => "builtin",
        }
    }
}

/// The daemon's answer to one specifier.
#[derive(Deserialize)]
struct Resolved {
    path: String,
    format: Format,
    source: Option<String>,
}

pub struct Modules {
    link: Link,
    /// Each module's path and format, by the URL it loads under.
    loaded: RefCell<HashMap<String, (String, Format)>>,
    /// The source of every module the daemon sent, by path.
    sources: RefCell<HashMap<String, Rc<str>>>,
    /// The names each built-in module exports, by its name.
    builtins: RefCell<HashMap<String, Vec<String>>>,
}

impl Modules {
    pub fn new(link: Link) -> Rc<Modules> {
        Rc::new(Modules {
            link,
            loaded: RefCell::default(),
            sources: RefCell::default(),
            builtins: RefCell::default(),
        })
    }

    fn resolve(
        &self,
        specifier: &str,
        referrer: Option<&str>,
        require: bool,
    ) -> Result<(String, Format), String> {
        let params = json!({ "specifier": specifier, "referrer": referrer, "require": require });
        let Resolved {
            path,
            format,
            source,
        } = self.link.ask("module", &params.to_string())?;
        if let Some(source) = source {
            self.sources
                .borrow_mut()
                .insert(path.clone(), source.into());
        }
        Ok((path, format))
    }

    fn source(&self, path: &str) -> Result<Rc<str>, JsErrorBox> {
        self.sources
            .borrow()
            .get(path)
            .cloned()
            .ok_or_else(|| JsErrorBox::generic(format!("{path} was never resolved")))
    }

    /// The URL a module loads under, kept with its path and format.
    fn url_of(&self, path: &str, format: Format) -> String {
        let url = if format == Format::Builtin {
            path.to_string()
        } else {
            let mut url = ModuleSpecifier::parse("file:///").expect("a fixed URL parses");
            url.set_path(path);
            url.into()
        };
        self.loaded
            .borrow_mut()
            .insert(url.clone(), (path.to_string(), format));
        url
    }

    fn load(&self, specifier: &ModuleSpecifier) -> Result<ModuleSource, JsErrorBox> {
        let Some((path, format)) = self.loaded.borrow().get(specifier.as_str()).cloned() else {
            return Err(JsErrorBox::generic(format!(
                "{specifier} was never resolved"
            )));
        };
        let (kind, code) = match format {
            Format::Esm => (ModuleType::JavaScript, self.source(&path)?.to_string()),
            Format::Json => (ModuleType::Json, self.source(&path)?.to_string()),
            Format::Cjs => {
                let names = assigned(&self.source(&path)?);
                let reach = format!("load({}, \"cjs\")", quoted(&path));
                (ModuleType::JavaScript, facade(&reach, &names))
            }
            Format::Builtin => {
                let name = path.trim_start_matches("node:");
                let names = self
                    .builtins
                    .borrow()
                    .get(name)
                    .cloned()
                    .unwrap_or_default();
                let reach = format!("builtin({})", quoted(name));
                (ModuleType::JavaScript, facade(&reach, &names))
            }
        };
        Ok(ModuleSource::new(
            kind,
            ModuleSourceCode::String(code.into()),
            specifier,
            None,
        ))
    }
}

fn quoted(text: &str) -> String {
    serde_json::Value::String(text.to_string()).to_string()
}

/// An ES module whose default export is what `reach` answers through the
/// prelude's module functions, and whose named exports are its `names`.
fn facade(reach: &str, names: &[String]) -> String {
    let mut code = format!(
        "const exported = globalThis[Symbol.for(\"hearthscale.node\")].{reach};\nexport default exported;\n"
    );
    for (i, name) in names.iter().filter(|n| *n != "default").enumerate() {
        let name = quoted(name);
        code.push_str(&format!(
            "const n{i} = exported[{name}];\nexport {{ n{i} as {name} }};\n"
        ));
    }
    code
}

/// The patterns that name what a CommonJS module assigns to its exports.
static ASSIGNED: LazyLock<[Regex; 3]> = LazyLock::new(|| {
    [
        r"(?:^|[^.\w$])(?:module\s*\.\s*)?exports\s*\.\s*([A-Za-z_$][\w$]*)\s*=[^=]",
        r#"(?:^|[^.\w$])(?:module\s*\.\s*)?exports\s*\[\s*["']([^"']+)["']\s*\]\s*=[^=]"#,
        r#"Object\s*\.\s*defineProperty\(\s*(?:module\s*\.\s*)?exports\s*,\s*["']([^"']+)["']"#,
    ]
    .map(|pattern| Regex::new(pattern).expect("a fixed pattern compiles"))
});

/// The object a CommonJS module assigns to `module.exports` whole.
static WHOLE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?:^|[^.\w$])module\s*\.\s*exports\s*=\s*\{([^}]*)\}")
        .expect("a fixed pattern compiles")
});

/// The names a CommonJS module's source assigns to its exports, each
/// once, in the order they first appear.
fn assigned(source: &str) -> Vec<String> {
    let mut found: Vec<(usize, String)> = Vec::new();
    for pattern in ASSIGNED.iter() {
        for captures in pattern.captures_iter(source) {
            if let Some(name) = captures.get(1) {
                found.push((name.start(), name.as_str().to_string()));
            }
        }
    }
    for captures in WHOLE.captures_iter(source) {
        let Some(body) = captures.get(1) else {
            continue;
        };
        for entry in body.as_str().split(',') {
            let key = entry.split(':').next().unwrap_or_default().trim();
            let key = key.trim_matches(|c| c == '"' || c == '\'');
            if !key.is_empty() && !key.starts_with("...") {
                found.push((body.start(), key.to_string()));
            }
        }
    }
    found.sort_by_key(|(at, _)| *at);
    let mut names: Vec<String> = Vec::new();
    for (_, name) in found {
        if !names.contains(&name) {
            names.push(name);
        }
    }
    names
}

/// The loader of a server isolate.
pub struct Loader(pub Rc<Modules>);

impl ModuleLoader for Loader {
    fn resolve(
        &self,
        specifier: &str,
        referrer: &str,
        _kind: ResolutionKind,
    ) -> ModuleResolveResponse {
        let from = self.0.loaded.borrow().get(referrer).map(|(p, _)| p.clone());
        let (path, format) = self
            .0
            .resolve(specifier, from.as_deref(), false)
            .map_err(JsErrorBox::generic)?;
        ModuleSpecifier::parse(&self.0.url_of(&path, format)).map_err(JsErrorBox::from_err)
    }

    fn load(
        &self,
        specifier: &ModuleSpecifier,
        _referrer: Option<&ModuleLoadReferrer>,
        _options: ModuleLoadOptions,
    ) -> ModuleLoadResponse {
        ModuleLoadResponse::Sync(self.0.load(specifier))
    }
}

fn modules(state: &OpState) -> Result<Rc<Modules>, JsErrorBox> {
    state
        .try_borrow::<Rc<Modules>>()
        .cloned()
        .ok_or_else(|| JsErrorBox::generic("only a server's isolate loads modules"))
}

/// A `require` of `specifier` from the module at `referrer`: the path it
/// names and its format.
#[op2]
#[serde]
pub fn op_hs_resolve(
    state: &mut OpState,
    #[string] specifier: &str,
    #[string] referrer: &str,
) -> Result<(String, &'static str), JsErrorBox> {
    let (path, format) = modules(state)?
        .resolve(specifier, Some(referrer), true)
        .map_err(JsErrorBox::generic)?;
    Ok((path, format.name()))
}

/// The URL and the source of a CommonJS or JSON module a `require` loads.
#[op2]
#[serde]
pub fn op_hs_module(
    state: &mut OpState,
    #[string] path: &str,
) -> Result<(String, String), JsErrorBox> {
    let modules = modules(state)?;
    let source = modules.source(path)?;
    Ok((modules.url_of(path, Format::Cjs), source.to_string()))
}

/// The names each built-in module of the prelude exports, as JSON.
#[op2(fast)]
pub fn op_hs_builtins(state: &mut OpState, #[string] names: &str) -> Result<(), JsErrorBox> {
    let names: HashMap<String, Vec<String>> =
        serde_json::from_str(names).map_err(JsErrorBox::from_err)?;
    *modules(state)?.builtins.borrow_mut() = names;
    Ok(())
}
