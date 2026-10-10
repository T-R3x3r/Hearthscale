//! `hearthscale pack [dir]`: the release artifacts of a repository. One
//! `<id>-<version>.zip` per package, holding the built folder's contents
//! at the archive root, which is the only shape the installer reads. A
//! folder with `app.json` packs as one package, whatever kind its manifest
//! makes it; one with `manifest.json` and no `app.json` as one theme; any
//! other folder packs each child that holds one of them, and each
//! grandchild that does under a child that holds neither, all under one
//! version, because one release carries one tag. The tag and the consent
//! facts are printed because they are what publishing asserts: the tag is
//! the manifest's version, and every fact becomes public on the browse
//! card.

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

use apps::market::{ARCHIVE_BYTES, ARCHIVE_ENTRIES};
use apps::{
    PackageFiles, connector_server, consent_facts, folder_files, manifest_kind, package_problems,
    parse_manifest_text,
};
use contract::app::{Manifest, McpServerDeclaration, Schemed, SurfaceDeclaration};
use contract::catalogue::ManifestKind;
use indexmap::IndexSet;
use jshost::servers::{builtin, unexported};
use sha2::{Digest, Sha256};
use toolkit::ids::hex;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipWriter};

use super::bundle::{bundle, imports};
use super::theme::{THEME_FOLDERS, THEME_SHEETS, lint_theme_sheet, parse_theme_manifest};

/// What a pack wrote: the zips and the one tag the release carries.
pub struct Packed {
    pub zips: Vec<PathBuf>,
    pub tag: String,
}

/// The folders and files a package carries beside its manifest as they
/// are, when present.
const CARRIED: [&str; 6] = [
    "prompt", "skills", "assets", "views", "icon.svg", "icon.png",
];

fn pictures(icon: &Schemed) -> [&str; 2] {
    match icon {
        Schemed::One(one) => [one.0.as_str(), one.0.as_str()],
        Schemed::PerScheme(pair) => [pair.light.0.as_str(), pair.dark.0.as_str()],
    }
}

/// The files a manifest names that the package runs or shows as they
/// are: its icons, the entries of its packaged views, and its bundled MCP
/// servers. A bundled server reads the files beside its entry as it runs,
/// such as the documents of its `ui://` views, so an entry below the
/// package root brings its whole folder.
fn named_files(manifest: &Manifest) -> Vec<String> {
    let surfaces = manifest.surfaces.as_deref().unwrap_or_default();
    let icons = manifest
        .icon
        .iter()
        .chain(surfaces.iter().filter_map(SurfaceDeclaration::icon))
        .flat_map(pictures);
    let views = surfaces.iter().filter_map(|s| match s {
        SurfaceDeclaration::View(view) if !view.entry.starts_with("ui://") => {
            Some(view.entry.as_str())
        }
        _ => None,
    });
    let servers = manifest
        .mcp
        .iter()
        .flatten()
        .filter_map(|server| match server {
            McpServerDeclaration::Bundled(bundled) => Some(
                bundled
                    .entry
                    .rsplit_once('/')
                    .map_or(bundled.entry.as_str(), |(folder, _)| folder),
            ),
            McpServerDeclaration::Remote(_) => None,
        });
    let named: IndexSet<&str> = icons.chain(views).chain(servers).collect();
    named.into_iter().map(str::to_string).collect()
}

/// The `package.json` nearest above each bundled server's entry, which
/// gives the entry its module type as Node reads it.
fn module_types(source: &Path, manifest: &Manifest) -> Vec<String> {
    let entries = manifest
        .mcp
        .iter()
        .flatten()
        .filter_map(|server| match server {
            McpServerDeclaration::Bundled(bundled) => Some(bundled.entry.as_str()),
            McpServerDeclaration::Remote(_) => None,
        });
    entries
        .filter_map(|entry| {
            let mut folder = Path::new(entry).parent();
            while let Some(dir) = folder {
                let nearest = dir.join("package.json");
                if source.join(&nearest).is_file() {
                    return Some(nearest.to_string_lossy().replace('\\', "/"));
                }
                folder = dir.parent();
            }
            None
        })
        .collect()
}

/// Copies a file or a folder with everything under it.
fn copy_tree(from: &Path, to: &Path) -> std::io::Result<()> {
    if from.is_dir() {
        fs::create_dir_all(to)?;
        for entry in fs::read_dir(from)? {
            let entry = entry?;
            copy_tree(&entry.path(), &to.join(entry.file_name()))?;
        }
        Ok(())
    } else {
        if let Some(parent) = to.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::copy(from, to).map(|_| ())
    }
}

fn io_words(e: std::io::Error) -> String {
    e.to_string()
}

/// Bundles the backend, `backend.ts` or `backend.js`, into one ES module
/// for a neutral platform: it runs in an isolate with no Node built-ins,
/// so one it imports fails the build. Mirrors the plain files. The build
/// lands outside the project folder, always, and the folder itself stays
/// in place across builds: a watcher on it keeps its handle.
pub async fn build_package(source: &Path, out: &Path) -> Result<(), String> {
    fs::create_dir_all(out).map_err(io_words)?;
    for entry in fs::read_dir(out).map_err(io_words)? {
        let path = entry.map_err(io_words)?.path();
        let removed = if path.is_dir() {
            fs::remove_dir_all(&path)
        } else {
            fs::remove_file(&path)
        };
        removed.map_err(io_words)?;
    }
    // Parsed for its errors here: a broken manifest stops the build.
    let text = fs::read_to_string(source.join("app.json")).map_err(io_words)?;
    let manifest = parse_manifest_text(&text)?;
    fs::copy(source.join("app.json"), out.join("app.json")).map_err(io_words)?;
    let carried = CARRIED.iter().map(|s| s.to_string());
    for name in carried
        .chain(named_files(&manifest))
        .chain(module_types(source, &manifest))
    {
        let from = source.join(&name);
        let to = out.join(&name);
        if from.exists() && !to.exists() {
            copy_tree(&from, &to).map_err(io_words)?;
        }
    }
    let backend = ["backend.ts", "backend.js"]
        .into_iter()
        .find(|name| source.join(name).exists());
    if let Some(backend) = backend {
        bundle(&source.join(backend), &out.join("backend.js")).await?;
    }
    Ok(())
}

/// A build folder under the OS temp path, keyed by the project path.
pub fn build_folder(source: &Path, purpose: &str) -> PathBuf {
    let digest = Sha256::digest(source.to_string_lossy().to_lowercase().as_bytes());
    let key = hex(&digest[..4]);
    temp_dir().join(format!("hearthscale-{purpose}-{key}"))
}

/// The temp folder of the system, as Node reads it.
fn temp_dir() -> PathBuf {
    ["TEMP", "TMP"]
        .iter()
        .find_map(|var| std::env::var_os(var).filter(|v| !v.is_empty()))
        .map_or_else(std::env::temp_dir, PathBuf::from)
}

/// Writes a zip of named files at its root, each deflated at the highest
/// level.
fn write_zip(zip: &Path, files: &[(String, Vec<u8>)]) -> Result<(), String> {
    let file = fs::File::create(zip).map_err(io_words)?;
    let mut writer = ZipWriter::new(file);
    let options = SimpleFileOptions::default()
        .compression_method(CompressionMethod::Deflated)
        .compression_level(Some(9));
    for (name, bytes) in files {
        writer
            .start_file(name.as_str(), options)
            .map_err(|e| e.to_string())?;
        writer.write_all(bytes).map_err(io_words)?;
    }
    writer.finish().map_err(|e| e.to_string())?;
    Ok(())
}

/// What a Marketplace install refuses of an archive that holds these
/// files: more bytes unpacked, or more entries, than it takes.
fn limit_problems(files: &[(String, Vec<u8>)]) -> Vec<String> {
    let mut problems = Vec::new();
    let bytes: u64 = files.iter().map(|(_, bytes)| bytes.len() as u64).sum();
    if bytes > ARCHIVE_BYTES {
        problems.push(format!(
            "the package unpacks to {} bytes, more than the {} MB a Marketplace install takes",
            bytes,
            ARCHIVE_BYTES / 1024 / 1024
        ));
    }
    if files.len() > ARCHIVE_ENTRIES {
        problems.push(format!(
            "the package holds {} files, more than the {ARCHIVE_ENTRIES} a Marketplace install takes",
            files.len()
        ));
    }
    problems
}

/// The bytes of every file a package holds, by its path inside it.
fn read_all(files: &PackageFiles) -> Result<Vec<(String, Vec<u8>)>, String> {
    files
        .names
        .iter()
        .map(|name| files.read(name).map(|bytes| (name.clone(), bytes)))
        .collect()
}

/// The Node built-ins each bundled MCP server's entry imports, or requires
/// by a literal name, that the platform does not give a server, and the
/// names it imports from one that the platform's module of it does not
/// export, in the words of its runtime. Only the entry's own code counts.
async fn server_problems(dir: &Path, manifest: &Manifest) -> Result<Vec<String>, String> {
    let mut problems = Vec::new();
    for server in manifest.mcp.iter().flatten() {
        let McpServerDeclaration::Bundled(bundled) = server else {
            continue;
        };
        let entry = dir.join(&bundled.entry);
        if !entry.is_file() {
            continue;
        }
        let found = imports(&entry).await?;
        for name in &found.modules {
            if let Err(refusal) = builtin(name) {
                problems.push(format!("{}: {refusal}", bundled.entry));
            }
        }
        for (module, name) in &found.unexported {
            problems.push(format!("{}: {}", bundled.entry, unexported(module, name)));
        }
    }
    Ok(problems)
}

async fn pack_app(source: &Path, out: &Path) -> Result<(PathBuf, String), String> {
    let built = build_folder(source, "pack");
    let checked = async {
        build_package(source, &built).await?;
        let text = fs::read_to_string(built.join("app.json")).map_err(io_words)?;
        let manifest = parse_manifest_text(&text)?;
        let files = folder_files(&built)?;
        let mut problems = package_problems(&manifest, &files);
        problems.extend(server_problems(&built, &manifest).await?);
        let all = read_all(&files)?;
        problems.extend(limit_problems(&all));
        let facts = if problems.is_empty() {
            consent_facts(&manifest, &files)?
        } else {
            Vec::new()
        };
        Ok::<_, String>((manifest, all, problems, facts))
    }
    .await;
    let _ = fs::remove_dir_all(&built);
    let (manifest, files, problems, facts) = checked?;
    if !problems.is_empty() {
        return Err(format!(
            "{} does not pack:\n  {}",
            source.display(),
            problems.join("\n  ")
        ));
    }
    if manifest_kind(&manifest) == ManifestKind::Connector {
        connector_server(&manifest)?;
    }
    let zip = out.join(format!("{}-{}.zip", manifest.id, manifest.version));
    write_zip(&zip, &files)?;
    println!("packed {} files into {}", files.len(), zip.display());
    println!("release tag: {}", manifest.version);
    println!("facts the listing publishes:");
    for fact in &facts {
        println!("  {fact}");
    }
    Ok((zip, manifest.version))
}

/// Every file under a folder, keyed by its path inside it.
fn files_under(dir: &Path, prefix: &str, files: &mut Vec<(String, Vec<u8>)>) -> Result<(), String> {
    for entry in fs::read_dir(dir).map_err(io_words)? {
        let entry = entry.map_err(io_words)?;
        let name = entry.file_name().to_string_lossy().into_owned();
        let relative = if prefix.is_empty() {
            name
        } else {
            format!("{prefix}/{name}")
        };
        if entry.path().is_dir() {
            files_under(&entry.path(), &relative, files)?;
        } else {
            files.push((relative, fs::read(entry.path()).map_err(io_words)?));
        }
    }
    Ok(())
}

/// The release artifact of a theme folder: the manifest, the sheets it
/// holds and its `icons/` and `fonts/`, after every sheet passes the lint
/// the client applies.
fn pack_theme(source: &Path, out: &Path) -> Result<(PathBuf, String), String> {
    let text = fs::read_to_string(source.join("manifest.json")).map_err(io_words)?;
    let manifest = parse_theme_manifest(&text)?;
    let mut files = vec![("manifest.json".to_string(), text.into_bytes())];
    let mut problems = Vec::new();
    for sheet in THEME_SHEETS {
        let Ok(css) = fs::read_to_string(source.join(sheet)) else {
            continue;
        };
        problems.extend(lint_theme_sheet(sheet, &css));
        files.push((sheet.to_string(), css.into_bytes()));
    }
    if !problems.is_empty() {
        return Err(format!(
            "the theme does not pass the lint:\n  {}",
            problems.join("\n  ")
        ));
    }
    for folder in THEME_FOLDERS {
        if source.join(folder).is_dir() {
            files_under(&source.join(folder), folder, &mut files)?;
        }
    }
    let problems = limit_problems(&files);
    if !problems.is_empty() {
        return Err(format!(
            "{} does not pack:\n  {}",
            source.display(),
            problems.join("\n  ")
        ));
    }
    let zip = out.join(format!("{}-{}.zip", manifest.id, manifest.version));
    write_zip(&zip, &files)?;
    println!("packed {} files into {}", files.len(), zip.display());
    println!("release tag: {}", manifest.version);
    Ok((zip, manifest.version))
}

fn is_app(dir: &Path) -> bool {
    dir.join("app.json").exists()
}

fn is_theme(dir: &Path) -> bool {
    !is_app(dir) && dir.join("manifest.json").exists()
}

fn is_package(dir: &Path) -> bool {
    is_app(dir) || is_theme(dir)
}

/// The folders under a folder, hidden ones and `node_modules` passed over.
fn folders_under(dir: &Path) -> Result<Vec<PathBuf>, String> {
    let mut folders = Vec::new();
    for entry in fs::read_dir(dir).map_err(io_words)? {
        let entry = entry.map_err(io_words)?;
        let name = entry.file_name().to_string_lossy().into_owned();
        if entry.file_type().is_ok_and(|t| t.is_dir())
            && !name.starts_with('.')
            && name != "node_modules"
        {
            folders.push(entry.path());
        }
    }
    Ok(folders)
}

/// Every package folder under a folder that is not one itself: each
/// child that holds a manifest, and each grandchild that holds one under
/// a child that holds none.
async fn pack_all(source: &Path) -> Result<Packed, String> {
    let mut candidates = Vec::new();
    for child in folders_under(source)? {
        if is_package(&child) {
            candidates.push(child);
        } else {
            candidates.extend(folders_under(&child)?.into_iter().filter(|d| is_package(d)));
        }
    }
    if candidates.is_empty() {
        return Err(format!(
            "{} holds no app.json, no manifest.json, and no folder with one",
            source.display()
        ));
    }
    let mut versions: IndexSet<String> = IndexSet::new();
    for dir in &candidates {
        let file = if is_app(dir) {
            "app.json"
        } else {
            "manifest.json"
        };
        let text = fs::read_to_string(dir.join(file)).map_err(io_words)?;
        let manifest: serde_json::Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
        versions.insert(
            manifest
                .get("version")
                .map_or("undefined".into(), toolkit::js::string_of),
        );
    }
    if versions.len() > 1 {
        let listed: Vec<&str> = versions.iter().map(String::as_str).collect();
        return Err(format!(
            "the packages carry different versions ({}); one release has one tag",
            listed.join(", ")
        ));
    }
    let mut zips = Vec::new();
    for dir in &candidates {
        let (zip, _) = if is_app(dir) {
            pack_app(dir, source).await?
        } else {
            pack_theme(dir, source)?
        };
        zips.push(zip);
    }
    let tag = versions.into_iter().next().unwrap_or_default();
    Ok(Packed { zips, tag })
}

/// Packs whatever the folder holds and answers the zips and the one tag
/// the release must carry.
pub async fn pack_folder(source: &Path) -> Result<Packed, String> {
    let out = source.parent().unwrap_or(source);
    if is_app(source) {
        let (zip, tag) = pack_app(source, out).await?;
        return Ok(Packed {
            zips: vec![zip],
            tag,
        });
    }
    if is_theme(source) {
        let (zip, tag) = pack_theme(source, out)?;
        return Ok(Packed {
            zips: vec![zip],
            tag,
        });
    }
    pack_all(source).await
}
