//! The bundler `pack` and `dev` build an app's own sources with: esbuild,
//! whose program travels beside this one, driven over its service protocol
//! so a plugin of this program answers the imports esbuild cannot
//! resolve. esbuild prints its own report of a failed build on standard
//! error; the failure then reads in the words of esbuild's JavaScript API.

use std::io::IsTerminal;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use async_trait::async_trait;
use esbuild_client::protocol::{
    BuildPlugin, BuildRequest, OnLoadSetupOptions, OnResolveSetupOptions,
};
use esbuild_client::{
    AnyError, BuiltinLoader, EsbuildService, EsbuildServiceOptions, OnEndArgs, OnEndResult,
    OnLoadArgs, OnLoadResult, OnResolveArgs, OnResolveResult, OnStartArgs, OnStartResult,
    PluginHandler,
};

/// The esbuild release the program beside this one is; the service
/// refuses a client that names another.
const ESBUILD_VERSION: &str = "0.24.2";

/// The namespace the types-only module lives in.
const TYPES: &str = "hearthscale-types";

/// What a bundle is built for: an app's backend, which runs in an
/// isolate with no Node built-ins, or its page in a browser.
pub enum Target {
    Neutral,
    Browser,
}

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
/// `outfile`.
pub async fn bundle(entry: &Path, outfile: &Path, target: Target) -> Result<(), String> {
    let mut flags = Vec::new();
    if std::io::stderr().is_terminal() {
        flags.push("--color=true".to_string());
    }
    flags.extend([
        "--log-level=warning".to_string(),
        "--log-limit=0".to_string(),
        "--bundle".to_string(),
        format!("--outfile={}", outfile.display()),
    ]);
    match target {
        Target::Neutral => flags.extend([
            "--platform=neutral".to_string(),
            "--format=esm".to_string(),
            "--main-fields=module,main".to_string(),
        ]),
        Target::Browser => {
            flags.extend(["--platform=browser".to_string(), "--format=esm".to_string()])
        }
    }
    let plugins = match target {
        Target::Neutral => Some(vec![BuildPlugin {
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
        }]),
        Target::Browser => None,
    };
    let working = std::env::current_dir().map_err(|e| e.to_string())?;
    let service = EsbuildService::new(
        program()?,
        ESBUILD_VERSION,
        Arc::new(TypesOnly),
        EsbuildServiceOptions::default(),
    )
    .await
    .map_err(|e| e.to_string())?;
    let built = service
        .client()
        .send_build_request(BuildRequest {
            entries: vec![(String::new(), entry.to_string_lossy().into_owned())],
            flags,
            write: true,
            abs_working_dir: working.to_string_lossy().into_owned(),
            plugins,
            ..Default::default()
        })
        .await;
    let _ = service.stop().await;
    let errors = match built.map_err(|e| e.to_string())? {
        Ok(response) => response.errors,
        Err(message) => vec![message],
    };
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
