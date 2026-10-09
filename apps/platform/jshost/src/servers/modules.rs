//! Module resolution for a server, as Node resolves, on the paths the
//! server sees: relative and absolute specifiers and `file:` URLs; bare
//! specifiers through the `node_modules` folders up from the referrer;
//! a package's `exports` (conditions in their order, `*` patterns), else
//! its `main`, else `index.js`; extensions and `/index` tried for a
//! `require` only. The format comes from the extension, and for `.js`
//! from the nearest `package.json`'s `type`. The built-ins a server may
//! load are the prelude's; any other is refused in words naming it. Each
//! module's source travels with its first answer only.

use std::collections::{HashMap, HashSet};
use std::sync::Arc;

use serde_json::{Value, json};
use toolkit::locked;

use super::folders::{Folders, HOME, Reach, dirname, join, normalize};
use crate::worker::Answer;

/// The built-in modules the prelude gives a server, each with the names
/// its module exports beside its default export, the whole module: an
/// import of any other name fails when the module links. Each name is a
/// property the prelude's module of that name holds.
const OFFERED: [(&str, &[&str]); 7] = [
    (
        "process",
        &[
            "env", "argv", "platform", "exitCode", "stdin", "stdout", "stderr", "cwd", "exit",
            "nextTick",
        ],
    ),
    ("buffer", &["Buffer"]),
    (
        "path",
        &[
            "sep",
            "delimiter",
            "resolve",
            "normalize",
            "isAbsolute",
            "join",
            "relative",
            "toNamespacedPath",
            "dirname",
            "basename",
            "extname",
            "format",
            "parse",
            "posix",
            "win32",
        ],
    ),
    ("os", &["homedir"]),
    ("crypto", &["createHash"]),
    (
        "fs",
        &[
            "constants",
            "promises",
            "readFileSync",
            "writeFileSync",
            "appendFileSync",
            "mkdirSync",
            "renameSync",
            "rmSync",
            "unlinkSync",
            "rmdirSync",
            "statSync",
            "lstatSync",
            "readdirSync",
            "accessSync",
            "existsSync",
        ],
    ),
    (
        "fs/promises",
        &[
            "constants",
            "readFile",
            "writeFile",
            "appendFile",
            "mkdir",
            "rename",
            "rm",
            "unlink",
            "rmdir",
            "stat",
            "lstat",
            "readdir",
            "access",
            "open",
        ],
    ),
];

/// Node's built-in modules that a bare specifier names.
const BUILTIN: &[&str] = &[
    "assert",
    "assert/strict",
    "async_hooks",
    "buffer",
    "child_process",
    "cluster",
    "console",
    "constants",
    "crypto",
    "dgram",
    "diagnostics_channel",
    "dns",
    "dns/promises",
    "domain",
    "events",
    "fs",
    "fs/promises",
    "http",
    "http2",
    "https",
    "inspector",
    "inspector/promises",
    "module",
    "net",
    "os",
    "path",
    "path/posix",
    "path/win32",
    "perf_hooks",
    "process",
    "punycode",
    "querystring",
    "readline",
    "readline/promises",
    "repl",
    "stream",
    "stream/consumers",
    "stream/promises",
    "stream/web",
    "string_decoder",
    "sys",
    "timers",
    "timers/promises",
    "tls",
    "trace_events",
    "tty",
    "url",
    "util",
    "util/types",
    "v8",
    "vm",
    "wasi",
    "worker_threads",
    "zlib",
];

#[derive(Clone, Copy, PartialEq, Eq)]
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

#[derive(Default)]
pub(super) struct Modules {
    /// Every `package.json` read, by its folder; none where there is none.
    manifests: std::sync::Mutex<HashMap<String, Option<Arc<Value>>>>,
    /// The modules whose source the server holds.
    sent: std::sync::Mutex<HashSet<String>>,
}

/// One resolution: whether it is a `require`, and from where.
struct Resolution<'a> {
    folders: &'a Folders,
    modules: &'a Modules,
    require: bool,
    /// The referrer, in words.
    from: &'a str,
}

impl Modules {
    /// The answer to the worker's `module` request: the path the
    /// specifier names, its format, and its source the first time.
    pub fn resolve(&self, folders: &Folders, params: &Value) -> Answer {
        let specifier = params
            .get("specifier")
            .and_then(Value::as_str)
            .ok_or("\"specifier\" is a string")?;
        let referrer = params.get("referrer").and_then(Value::as_str);
        let resolution = Resolution {
            folders,
            modules: self,
            require: params.get("require").and_then(Value::as_bool) == Some(true),
            from: referrer.unwrap_or(HOME),
        };
        let base = referrer.map_or(HOME, dirname);
        let (path, format) = resolution.resolve(specifier, base)?;
        let mut answer = json!({ "path": path, "format": format.name() });
        if format != Format::Builtin && locked(&self.sent).insert(path.clone()) {
            let read = folders
                .locate(&path, Reach::Read, true, "open")
                .and_then(|real| {
                    std::fs::read(&real).map_err(|e| {
                        toolkit::files::node_words(&e, "open", std::path::Path::new(&path))
                    })
                });
            let source = match read {
                Ok(source) => source,
                Err(words) => {
                    locked(&self.sent).remove(&path);
                    return Err(words);
                }
            };
            let source = String::from_utf8_lossy(&source);
            answer["source"] = Value::String(source.trim_start_matches('\u{feff}').to_string());
        }
        Ok(answer)
    }
}

impl Resolution<'_> {
    fn resolve(&self, specifier: &str, base: &str) -> Result<(String, Format), String> {
        if let Some(name) = builtin(specifier)? {
            return Ok((name, Format::Builtin));
        }
        let path = if specifier.starts_with("file:") {
            file_path(specifier)?
        } else if specifier.starts_with('/') {
            normalize(specifier)
        } else if specifier == "."
            || specifier == ".."
            || specifier.starts_with("./")
            || specifier.starts_with("../")
        {
            join(base, specifier)
        } else if specifier.starts_with('#') {
            return Err(format!(
                "package imports such as \"{specifier}\" are not supported, imported from {}",
                self.from
            ));
        } else {
            let path = self.package(specifier, base)?;
            return Ok((path.clone(), self.format(&path)?));
        };
        let found = if self.require {
            self.as_file(&path).or_else(|| self.as_folder(&path))
        } else {
            self.exact(&path)?
        };
        let path = found.ok_or_else(|| self.missing(specifier))?;
        Ok((path.clone(), self.format(&path)?))
    }

    fn missing(&self, specifier: &str) -> String {
        if self.require {
            format!("Cannot find module '{specifier}' from {}", self.from)
        } else {
            format!(
                "Cannot find module '{specifier}' imported from {}",
                self.from
            )
        }
    }

    /// What is at a path: a file, a folder or nothing the server reaches.
    fn kind(&self, path: &str) -> Option<bool> {
        let real = self.folders.locate(path, Reach::Read, true, "stat").ok()?;
        std::fs::metadata(real).ok().map(|m| m.is_file())
    }

    fn is_file(&self, path: &str) -> bool {
        self.kind(path) == Some(true)
    }

    fn is_dir(&self, path: &str) -> bool {
        self.kind(path) == Some(false)
    }

    /// An import's path, which names its file exactly.
    fn exact(&self, path: &str) -> Result<Option<String>, String> {
        match self.kind(path) {
            Some(true) => Ok(Some(path.to_string())),
            Some(false) => Err(format!(
                "Directory import '{path}' is not supported resolving ES modules imported from {}",
                self.from
            )),
            None => Ok(None),
        }
    }

    fn as_file(&self, path: &str) -> Option<String> {
        ["", ".js", ".json", ".node"]
            .iter()
            .map(|ext| format!("{path}{ext}"))
            .find(|candidate| self.is_file(candidate))
    }

    fn as_index(&self, dir: &str) -> Option<String> {
        ["index.js", "index.json", "index.node"]
            .iter()
            .map(|name| join(dir, name))
            .find(|candidate| self.is_file(candidate))
    }

    /// A folder's module: its `package.json`'s `main`, else its index.
    fn as_folder(&self, dir: &str) -> Option<String> {
        let main = self
            .manifest(dir)
            .and_then(|m| m.get("main").and_then(Value::as_str).map(str::to_string));
        if let Some(main) = main {
            let main = join(dir, &main);
            if let Some(found) = self.as_file(&main).or_else(|| self.as_index(&main)) {
                return Some(found);
            }
        }
        self.as_index(dir)
    }

    /// A `package.json` the server reaches, parsed once.
    fn manifest(&self, dir: &str) -> Option<Arc<Value>> {
        if let Some(held) = locked(&self.modules.manifests).get(dir) {
            return held.clone();
        }
        let read = self
            .folders
            .locate(&join(dir, "package.json"), Reach::Read, true, "open")
            .ok()
            .and_then(|real| std::fs::read_to_string(real).ok())
            .and_then(|text| serde_json::from_str::<Value>(&text).ok())
            .map(Arc::new);
        locked(&self.modules.manifests).insert(dir.to_string(), read.clone());
        read
    }

    /// A bare specifier: the package found up from `base`, and the module
    /// of it the specifier names.
    fn package(&self, specifier: &str, base: &str) -> Result<String, String> {
        let (name, subpath) = split_package(specifier)
            .ok_or_else(|| format!("Invalid module specifier '{specifier}' from {}", self.from))?;
        let mut dir = base.to_string();
        loop {
            if !dir.ends_with("/node_modules") {
                let candidate = join(&dir, &format!("node_modules/{name}"));
                if self.is_dir(&candidate) {
                    return self.in_package(&candidate, &subpath, specifier);
                }
            }
            if dir == "/" {
                break;
            }
            dir = dirname(&dir).to_string();
        }
        Err(if self.require {
            self.missing(specifier)
        } else {
            format!("Cannot find package '{name}' imported from {}", self.from)
        })
    }

    fn in_package(&self, dir: &str, subpath: &str, specifier: &str) -> Result<String, String> {
        let manifest = self.manifest(dir);
        if let Some(exports) = manifest.as_ref().and_then(|m| m.get("exports"))
            && !exports.is_null()
        {
            let target = self.exports(dir, subpath, exports)?;
            return if self.is_file(&target) {
                Ok(target)
            } else {
                Err(self.missing(&target))
            };
        }
        if subpath == "." {
            return self.as_folder(dir).ok_or_else(|| self.missing(specifier));
        }
        let path = join(dir, subpath);
        let found = if self.require {
            self.as_file(&path).or_else(|| self.as_folder(&path))
        } else {
            self.exact(&path)?
        };
        found.ok_or_else(|| self.missing(specifier))
    }

    /// The conditions an export target is chosen by, besides `default`.
    fn conditions(&self) -> [&'static str; 2] {
        [if self.require { "require" } else { "import" }, "node"]
    }

    /// The file a package's `exports` maps a subpath to.
    fn exports(&self, dir: &str, subpath: &str, exports: &Value) -> Result<String, String> {
        let not_exported = || {
            format!(
                "Package subpath '{subpath}' is not defined by \"exports\" in {dir}/package.json"
            )
        };
        let subpaths = exports
            .as_object()
            .filter(|map| map.keys().next().is_some_and(|k| k.starts_with('.')));
        let Some(map) = subpaths else {
            return if subpath == "." {
                self.target(dir, exports, None)?.ok_or_else(not_exported)
            } else {
                Err(not_exported())
            };
        };
        if let Some(target) = map.get(subpath).filter(|_| !subpath.contains('*')) {
            return self.target(dir, target, None)?.ok_or_else(not_exported);
        }
        let mut best: Option<(&str, &str)> = None;
        for key in map.keys() {
            let Some(star) = key.find('*') else {
                continue;
            };
            let (prefix, trailer) = (&key[..star], &key[star + 1..]);
            if key.rfind('*') == Some(star)
                && subpath.starts_with(prefix)
                && subpath.len() >= key.len()
                && subpath.ends_with(trailer)
                && best.is_none_or(|(held, _)| prefers(held, key))
            {
                best = Some((key, &subpath[star..subpath.len() - trailer.len()]));
            }
        }
        let (key, matched) = best.ok_or_else(not_exported)?;
        self.target(dir, &map[key], Some(matched))?
            .ok_or_else(not_exported)
    }

    /// An export target: a path in the package, the first of an array
    /// that resolves, or the first condition of an object that applies.
    fn target(
        &self,
        dir: &str,
        target: &Value,
        matched: Option<&str>,
    ) -> Result<Option<String>, String> {
        match target {
            Value::String(path) => {
                let Some(inside) = path.strip_prefix("./") else {
                    return Err(format!(
                        "Invalid \"exports\" target \"{path}\" in {dir}/package.json"
                    ));
                };
                let inside = match matched {
                    Some(matched) => inside.replace('*', matched),
                    None => inside.to_string(),
                };
                let resolved = join(dir, &inside);
                if resolved.starts_with(&format!("{dir}/")) {
                    Ok(Some(resolved))
                } else {
                    Err(format!(
                        "Invalid \"exports\" target \"{path}\" in {dir}/package.json"
                    ))
                }
            }
            Value::Array(items) => {
                let mut last = Ok(None);
                for item in items {
                    last = self.target(dir, item, matched);
                    if let Ok(Some(_)) = last {
                        return last;
                    }
                }
                last
            }
            Value::Object(map) => {
                for (condition, value) in map {
                    if (condition == "default" || self.conditions().contains(&condition.as_str()))
                        && let Some(found) = self.target(dir, value, matched)?
                    {
                        return Ok(Some(found));
                    }
                }
                Ok(None)
            }
            _ => Ok(None),
        }
    }

    /// The format of a module file.
    fn format(&self, path: &str) -> Result<Format, String> {
        let name = path.rsplit('/').next().unwrap_or_default();
        let extension = name.rfind('.').map_or("", |at| &name[at..]);
        match extension {
            ".mjs" => Ok(Format::Esm),
            ".cjs" => Ok(Format::Cjs),
            ".json" => Ok(Format::Json),
            ".node" => Err(format!(
                "a bundled MCP server cannot load the native addon {path}"
            )),
            ".js" | "" => Ok(self.package_type(path)),
            _ if self.require => Ok(Format::Cjs),
            other => Err(format!("Unknown file extension \"{other}\" for {path}")),
        }
    }

    /// `module` or `commonjs`, as the nearest `package.json` says.
    fn package_type(&self, path: &str) -> Format {
        let mut dir = dirname(path).to_string();
        loop {
            if let Some(manifest) = self.manifest(&dir) {
                return if manifest.get("type").and_then(Value::as_str) == Some("module") {
                    Format::Esm
                } else {
                    Format::Cjs
                };
            }
            if dir == "/" {
                return Format::Cjs;
            }
            dir = dirname(&dir).to_string();
        }
    }
}

/// Whether the `exports` pattern `key` matches more closely than `held`:
/// a longer part before its `*`, then a longer key.
fn prefers(held: &str, key: &str) -> bool {
    let base = |k: &str| k.find('*').map_or(k.len(), |at| at + 1);
    match base(key).cmp(&base(held)) {
        std::cmp::Ordering::Greater => true,
        std::cmp::Ordering::Less => false,
        std::cmp::Ordering::Equal => key.len() > held.len(),
    }
}

/// The built-in a specifier names: `node:` with any name, or a bare name
/// of Node's; refused in words when the prelude has no such module.
pub fn builtin(specifier: &str) -> Result<Option<String>, String> {
    let name = match specifier.strip_prefix("node:") {
        Some(name) => name,
        None if BUILTIN.contains(&specifier) => specifier,
        None => return Ok(None),
    };
    if exports(name).is_some() {
        Ok(Some(format!("node:{name}")))
    } else {
        Err(format!("a bundled MCP server cannot load node:{name}"))
    }
}

/// The names the module of a built-in a server loads exports, by the
/// module's name; none for a module the prelude does not give.
pub fn exports(name: &str) -> Option<&'static [&'static str]> {
    OFFERED
        .iter()
        .find(|(module, _)| *module == name)
        .map(|(_, names)| *names)
}

/// The runtime's words for an import of a name that the module it names
/// does not export, as V8 refuses it when the module links.
pub fn unexported(specifier: &str, name: &str) -> String {
    format!("The requested module '{specifier}' does not provide an export named '{name}'")
}

/// A package specifier's name and the subpath in it, as `.` or `./x`.
fn split_package(specifier: &str) -> Option<(String, String)> {
    let mut parts = specifier.splitn(3, '/');
    let first = parts.next()?;
    let (name, rest) = if first.starts_with('@') {
        let second = parts.next().filter(|s| !s.is_empty())?;
        (format!("{first}/{second}"), parts.next())
    } else {
        let rest = specifier.split_once('/').map(|(_, rest)| rest);
        (first.to_string(), rest)
    };
    if name.starts_with('.') || name.contains(['\\', '%']) || first.is_empty() {
        return None;
    }
    let subpath = rest.map_or_else(|| ".".to_string(), |rest| format!("./{rest}"));
    Some((name, subpath))
}

/// The path a `file:` URL names.
fn file_path(specifier: &str) -> Result<String, String> {
    let url = url::Url::parse(specifier).map_err(|_| format!("{specifier} is not a URL"))?;
    if !matches!(url.host_str(), None | Some("" | "localhost")) {
        return Err(format!("{specifier} names another host"));
    }
    let path = percent_encoding::percent_decode_str(url.path())
        .decode_utf8()
        .map_err(|_| format!("{specifier} is not a path"))?;
    Ok(normalize(&path))
}
