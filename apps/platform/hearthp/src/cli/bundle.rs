//! esbuild, whose program travels beside this one, driven over its
//! service protocol: the bundler `pack` and `dev` build an app's backend
//! with, where a plugin of this program answers the imports esbuild cannot
//! resolve, and the reader of the modules a bundled MCP server's entry
//! imports and of the names it imports from the built-ins, which `pack`
//! checks. esbuild prints its own report of a failed
//! backend build on standard error; a failure reads in the words of
//! esbuild's JavaScript API.

use std::collections::BTreeSet;
use std::io::IsTerminal;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, PoisonError};

use async_trait::async_trait;
use esbuild_client::protocol::{
    BuildPlugin, BuildRequest, ImportKind, Message, OnLoadSetupOptions, OnResolveSetupOptions,
};
use esbuild_client::{
    AnyError, BuiltinLoader, EsbuildService, EsbuildServiceOptions, OnEndArgs, OnEndResult,
    OnLoadArgs, OnLoadResult, OnResolveArgs, OnResolveResult, OnStartArgs, OnStartResult,
    PluginHandler,
};
use jshost::servers::{builtin, exports};

/// The esbuild release the program beside this one is; the service
/// refuses a client that names another.
const ESBUILD_VERSION: &str = "0.24.2";

/// The namespace the types-only module lives in.
const TYPES: &str = "hearthscale-types";

/// `@hearthscale/app` holds types only: an import of it bundles as an
/// empty module.
struct TypesOnly;

#[async_trait(?Send)]
impl PluginHandler for TypesOnly {
    async fn on_resolve(&self, args: OnResolveArgs) -> Result<Option<OnResolveResult>, AnyError> {
        Ok((args.path == "@hearthscale/app").then(|| OnResolveResult {
            path: Some("app".into()),
            namespace: Some(TYPES.into()),
            ..Default::default()
        }))
    }

    async fn on_load(&self, args: OnLoadArgs) -> Result<Option<OnLoadResult>, AnyError> {
        Ok((args.namespace == TYPES).then(|| OnLoadResult {
            id: args.ids.first().copied(),
            contents: Some(b"export {};".to_vec()),
            loader: Some(BuiltinLoader::Js),
            ..Default::default()
        }))
    }

    async fn on_start(&self, _args: OnStartArgs) -> Result<Option<OnStartResult>, AnyError> {
        Ok(None)
    }

    async fn on_end(&self, _args: OnEndArgs) -> Result<Option<OnEndResult>, AnyError> {
        Ok(None)
    }
}

/// The namespace a built-in that a server loads is read in.
const BUILTIN: &str = "hearthscale-builtin";

/// Holds the module each `import` and each `require` of a literal name
/// names. A built-in that a server loads is read as a module that exports
/// the names the runtime's module of it exports, so an import of another
/// name fails the build as it fails the runtime's link; every other
/// import stays outside the build.
#[derive(Default)]
struct Imports {
    named: Mutex<BTreeSet<String>>,
}

#[async_trait(?Send)]
impl PluginHandler for Imports {
    async fn on_resolve(&self, args: OnResolveArgs) -> Result<Option<OnResolveResult>, AnyError> {
        if args.kind == ImportKind::EntryPoint {
            return Ok(None);
        }
        let named = matches!(
            args.kind,
            ImportKind::ImportStatement | ImportKind::RequireCall
        );
        if named {
            self.named
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
                .insert(args.path.clone());
        }
        let given = named && matches!(builtin(&args.path), Ok(Some(_)));
        Ok(Some(OnResolveResult {
            path: Some(args.path),
            external: Some(!given),
            namespace: given.then(|| BUILTIN.into()),
            ..Default::default()
        }))
    }

    async fn on_load(&self, args: OnLoadArgs) -> Result<Option<OnLoadResult>, AnyError> {
        if args.namespace != BUILTIN {
            return Ok(None);
        }
        let module = args.path.strip_prefix("node:").unwrap_or(&args.path);
        let names = exports(module).unwrap_or_default();
        let mut contents = String::from("const given = undefined;\nexport default given;\n");
        for name in names {
            contents.push_str(&format!(
                "export {{ given as {} }};\n",
                serde_json::Value::String((*name).to_string())
            ));
        }
        Ok(Some(OnLoadResult {
            id: args.ids.first().copied(),
            contents: Some(contents.into_bytes()),
            loader: Some(BuiltinLoader::Js),
            ..Default::default()
        }))
    }

    async fn on_start(&self, _args: OnStartArgs) -> Result<Option<OnStartResult>, AnyError> {
        Ok(None)
    }

    async fn on_end(&self, _args: OnEndArgs) -> Result<Option<OnEndResult>, AnyError> {
        Ok(None)
    }
}

/// The esbuild program beside this one.
fn program() -> Result<PathBuf, String> {
    let path = std::env::current_exe()
        .map_err(|e| e.to_string())?
        .with_file_name(if cfg!(windows) {
            "esbuild.exe"
        } else {
            "esbuild"
        });
    if path.is_file() {
        Ok(path)
    } else {
        Err("the bundler esbuild is not in this build of Hearthscale".into())
    }
}

/// Bundles one entry and everything it imports into one ES module at
/// `outfile`, for the browser platform: a backend runs in an isolate with
/// the web's globals and no Node built-ins, so a library's build for
/// browsers is the one that runs there, and its `browser` field's map
/// stands in for the built-ins it names. A built-in it still imports fails
/// the build.
pub async fn bundle(entry: &Path, outfile: &Path) -> Result<(), String> {
    let outfile = std::path::absolute(outfile).map_err(|e| e.to_string())?;
    let mut flags = Vec::new();
    if std::io::stderr().is_terminal() {
        flags.push("--color=true".to_string());
    }
    flags.extend([
        "--log-level=warning".to_string(),
        "--log-limit=0".to_string(),
        "--bundle".to_string(),
        format!("--outfile={}", outfile.display()),
        "--platform=browser".to_string(),
        "--format=esm".to_string(),
    ]);
    let plugin = BuildPlugin {
        name: "hearthscale-app-types".into(),
        on_start: false,
        on_end: false,
        on_resolve: vec![OnResolveSetupOptions {
            id: 0,
            filter: "^@hearthscale\\/app$".into(),
            namespace: String::new(),
        }],
        on_load: vec![OnLoadSetupOptions {
            id: 1,
            filter: ".*".into(),
            namespace: TYPES.into(),
        }],
    };
    failed(&build(entry, flags, plugin, Arc::new(TypesOnly), true).await?)
}

/// What one entry of a bundled MCP server imports.
pub struct EntryImports {
    /// Each module an `import` or a `require` of a literal name names, as
    /// the code writes it, sorted.
    pub modules: Vec<String>,
    /// Each name an `import` or an `export … from` takes from a built-in
    /// that a server loads and that its module does not export, with the
    /// module as the code writes it.
    pub unexported: Vec<(String, String)>,
}

/// The module and the name of esbuild's error for an import of a name a
/// built-in's module does not export.
fn unexported_in(error: &Message) -> Option<(String, String)> {
    let rest = error
        .text
        .strip_prefix(&format!("No matching export in \"{BUILTIN}:"))?;
    let (module, name) = rest.strip_suffix('"')?.split_once("\" for import \"")?;
    Some((module.to_string(), name.to_string()))
}

/// What one entry imports. esbuild reads the entry and the built-ins it
/// imports alone, and writes nothing.
pub async fn imports(entry: &Path) -> Result<EntryImports, String> {
    let flags = [
        "--log-level=silent",
        "--log-limit=0",
        "--bundle",
        "--platform=neutral",
        "--format=esm",
    ]
    .map(String::from)
    .to_vec();
    let plugin = BuildPlugin {
        name: "hearthscale-server-imports".into(),
        on_start: false,
        on_end: false,
        on_resolve: vec![OnResolveSetupOptions {
            id: 0,
            filter: ".*".into(),
            namespace: String::new(),
        }],
        on_load: vec![OnLoadSetupOptions {
            id: 1,
            filter: ".*".into(),
            namespace: BUILTIN.into(),
        }],
    };
    let handler = Arc::new(Imports::default());
    let mut unexported = Vec::new();
    let mut other = Vec::new();
    for error in build(entry, flags, plugin, handler.clone(), false).await? {
        match unexported_in(&error) {
            Some(found) => unexported.push(found),
            None => other.push(error),
        }
    }
    failed(&other)?;
    let named = std::mem::take(&mut *handler.named.lock().unwrap_or_else(PoisonError::into_inner));
    Ok(EntryImports {
        modules: named.into_iter().collect(),
        unexported,
    })
}

/// One build of one entry with one plugin, its handler answering the
/// plugin's callbacks; the errors it ended with. esbuild runs in the
/// entry's folder, because the module paths it writes into a bundle are
/// relative to its working folder: a release built anywhere holds the same
/// bytes, which is what the Marketplace's build check compares.
async fn build(
    entry: &Path,
    flags: Vec<String>,
    plugin: BuildPlugin,
    handler: Arc<dyn PluginHandler>,
    write: bool,
) -> Result<Vec<Message>, String> {
    let entry = std::path::absolute(entry).map_err(|e| e.to_string())?;
    let working = entry.parent().unwrap_or(&entry);
    let service = EsbuildService::new(
        program()?,
        ESBUILD_VERSION,
        handler,
        EsbuildServiceOptions::default(),
    )
    .await
    .map_err(|e| e.to_string())?;
    let built = service
        .client()
        .send_build_request(BuildRequest {
            entries: vec![(String::new(), entry.to_string_lossy().into_owned())],
            flags,
            write,
            abs_working_dir: working.to_string_lossy().into_owned(),
            plugins: Some(vec![plugin]),
            ..Default::default()
        })
        .await;
    let _ = service.stop().await;
    Ok(match built.map_err(|e| e.to_string())? {
        Ok(response) => response.errors,
        Err(message) => vec![message],
    })
}

/// A build's errors in the words of esbuild's JavaScript API; none is a
/// build that succeeded.
fn failed(errors: &[Message]) -> Result<(), String> {
    if errors.is_empty() {
        return Ok(());
    }
    let count = errors.len();
    let mut text = format!(
        "Build failed with {count} error{}:",
        if count < 2 { "" } else { "s" }
    );
    for (i, error) in errors.iter().take(6).enumerate() {
        if i == 5 {
            text.push_str("\n...");
            break;
        }
        let plugin = if error.plugin_name.is_empty() {
            String::new()
        } else {
            format!("[plugin: {}] ", error.plugin_name)
        };
        match &error.location {
            Some(at) => text.push_str(&format!(
                "\n{}:{}:{}: ERROR: {plugin}{}",
                at.file, at.line, at.column, error.text
            )),
            None => text.push_str(&format!("\nerror: {}", error.text)),
        }
    }
    Err(text)
}
