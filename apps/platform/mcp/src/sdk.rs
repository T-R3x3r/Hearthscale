//! The packages a connector's entry may import, `@modelcontextprotocol/sdk`
//! and `zod`, with everything they depend on, copied once from the
//! platform's own tree into `<data>/connectors/.sdk/node_modules` and
//! refreshed when the SDK's version changes. Every connector's folder
//! links its `node_modules` there, so an entry resolves the SDK as any
//! Node program would, inside a tree its isolate may read.

use std::collections::{HashSet, VecDeque};
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use serde_json::Value;
use toolkit::files::atomic_write;

const SDK: &str = "@modelcontextprotocol/sdk";

/// A package's folder as Node's lookup finds it from `from`: the nearest
/// `node_modules/<name>` up the tree, through links to its real place.
fn package_dir(from: &Path, name: &str) -> Option<PathBuf> {
    let mut dir = dunce::canonicalize(from).unwrap_or_else(|_| from.to_path_buf());
    loop {
        let candidate = name
            .split('/')
            .fold(dir.join("node_modules"), |path, part| path.join(part));
        if candidate.join("package.json").is_file() {
            return dunce::canonicalize(&candidate).ok();
        }
        if !dir.pop() {
            return None;
        }
    }
}

fn manifest_of(dir: &Path) -> io::Result<Value> {
    let text = fs::read_to_string(dir.join("package.json"))?;
    serde_json::from_str(&text).map_err(io::Error::other)
}

fn copy_tree(from: &Path, to: &Path) -> io::Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let target = to.join(entry.file_name());
        let path = entry.path();
        if fs::metadata(&path)?.is_dir() {
            copy_tree(&path, &target)?;
        } else {
            fs::copy(&path, &target)?;
        }
    }
    Ok(())
}

/// The copy of the SDK the connectors link to, made from the platform's
/// tree beside its program when the stamp names another version.
pub fn ensure_sdk(connectors_dir: &Path) -> Result<PathBuf, String> {
    let here = std::env::current_exe()
        .map_err(|e| e.to_string())?
        .parent()
        .map(Path::to_path_buf)
        .ok_or("the platform's program has no folder")?;
    let sdk_dir =
        package_dir(&here, SDK).ok_or("the platform ships no @modelcontextprotocol/sdk")?;
    let version = manifest_of(&sdk_dir)
        .map_err(|e| e.to_string())?
        .get("version")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string();
    let target = connectors_dir.join(".sdk");
    let stamp = target.join("version");
    let modules = target.join("node_modules");
    if fs::read_to_string(&stamp).is_ok_and(|held| held == version) {
        return Ok(modules);
    }
    let _ = fs::remove_dir_all(&target);
    let mut copied = HashSet::new();
    let mut queue = VecDeque::from([(SDK.to_string(), here), ("zod".to_string(), sdk_dir)]);
    while let Some((name, from)) = queue.pop_front() {
        if copied.contains(&name) {
            continue;
        }
        let Some(source) = package_dir(&from, &name) else {
            continue;
        };
        copied.insert(name.clone());
        let destination = name
            .split('/')
            .fold(modules.clone(), |path, part| path.join(part));
        copy_tree(&source, &destination).map_err(|e| format!("{}: {e}", source.display()))?;
        let manifest = manifest_of(&source).map_err(|e| e.to_string())?;
        for field in ["dependencies", "optionalDependencies"] {
            for dependency in manifest
                .get(field)
                .and_then(Value::as_object)
                .into_iter()
                .flat_map(|deps| deps.keys())
            {
                queue.push_back((dependency.clone(), source.clone()));
            }
        }
    }
    atomic_write(&stamp, version.as_bytes()).map_err(|e| e.to_string())?;
    Ok(modules)
}

/// Points a connector folder's `node_modules` at the SDK copy.
pub fn link_sdk(folder: &Path, tree: &Path) -> Result<(), String> {
    let link = folder.join("node_modules");
    if fs::symlink_metadata(&link).is_ok() {
        remove_link(&link).map_err(|e| format!("{}: {e}", link.display()))?;
    }
    make_link(tree, &link).map_err(|e| format!("{}: {e}", link.display()))
}

#[cfg(windows)]
fn make_link(target: &Path, link: &Path) -> io::Result<()> {
    junction::create(target, link)
}

#[cfg(windows)]
fn remove_link(link: &Path) -> io::Result<()> {
    if junction::exists(link).unwrap_or(false) {
        fs::remove_dir(link)
    } else {
        fs::remove_dir_all(link)
    }
}

#[cfg(unix)]
fn make_link(target: &Path, link: &Path) -> io::Result<()> {
    std::os::unix::fs::symlink(target, link)
}

#[cfg(unix)]
fn remove_link(link: &Path) -> io::Result<()> {
    if fs::symlink_metadata(link)?.file_type().is_symlink() {
        fs::remove_file(link)
    } else {
        fs::remove_dir_all(link)
    }
}
