//! Places beside the executable what it serves and runs:
//!
//! - the kit every view loads, as `ui/`: the sheets and fonts of the app
//!   UI kit's build, `packages/app-ui/dist`, the same files the package
//!   publishes, and the MCP Apps SDK's browser build as `ui/mcp-apps.js`.
//!   The kit is built by the workspace's `pnpm build`; a checkout without
//!   that build stages no kit, says so, and the daemon then serves none;
//! - esbuild, which `pack` and `dev` run to bundle an app's own sources:
//!   the program esbuild publishes on npm for the build's target, of the
//!   one version the CLI speaks, checked against the digest npm records
//!   for it. The download is kept in the build's own folder, so a build
//!   fetches it once.

use std::env;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};

use base64::Engine;
use sha2::{Digest, Sha512};

const ESBUILD_VERSION: &str = "0.24.2";

/// The npm package of each target esbuild publishes a program for, with
/// the SHA-512 digest npm records for its archive.
const ESBUILD_PACKAGES: [(&str, &str, &str); 6] = [
    (
        "windows-x86_64",
        "win32-x64",
        "7VTgWzgMGvup6aSqDPLiW5zHaxYJGTO4OokMjIlrCtf+VpEL+cXKtCvg723iguPYI5oaUNdS+/V7OU2gvXVWEg==",
    ),
    (
        "windows-aarch64",
        "win32-arm64",
        "LihEQ2BBKVFLOC9ZItT9iFprsE9tqjDjnbulhHoFxYQtQfai7qfluVODIYxt1PgdoyQkz23+01rzwNwYfutxUQ==",
    ),
    (
        "macos-aarch64",
        "darwin-arm64",
        "kj3AnYWc+CekmZnS5IPu9D+HWtUI49hbnyqk0FLEJDbzCIQt7hg7ucF1SQAilhtYpIujfaHr6O0UHlzzSPdOeA==",
    ),
    (
        "macos-x86_64",
        "darwin-x64",
        "WeSrmwwHaPkNR5H3yYfowhZcbriGqooyu3zI/3GGpF8AyUdsrrP0X6KumITGA9WOyiJavnGZUwPGvxvwfWPHIA==",
    ),
    (
        "linux-x86_64",
        "linux-x64",
        "8Qi4nQcCTbLnK9WoMjdC9NiTG6/E38RNICU6sUNqK0QFxCYgoARqVqxdFmWkdonVsvGqWhmm7MO0jyTqLqwj0Q==",
    ),
    (
        "linux-aarch64",
        "linux-arm64",
        "7HnAD6074BW43YvvUmE/35Id9/NB7BeX5EoNkK9obndmZBUk8xmJJeU7DwmUeN7tkysslb2eSl6CTrYz6oEMQg==",
    ),
];

fn main() {
    println!("cargo:rerun-if-changed=build.rs");
    // OUT_DIR is `<target>/<profile>/build/<crate>-<hash>/out`; the
    // executable lies in `<target>/<profile>`.
    let out = PathBuf::from(env::var("OUT_DIR").expect("cargo names the output folder"));
    let profile = out
        .ancestors()
        .nth(3)
        .unwrap_or_else(|| panic!("no profile folder above {}", out.display()))
        .to_path_buf();
    stage_kit(&profile);
    place_esbuild(&out, &profile);
}

fn stage_kit(profile: &Path) {
    let manifest_dir =
        PathBuf::from(env::var("CARGO_MANIFEST_DIR").expect("cargo names the crate"));
    let repo = manifest_dir.join("../../..");
    let built = repo.join("packages/app-ui/dist");
    let sdk_package = repo.join("node_modules/@modelcontextprotocol/ext-apps");
    println!("cargo:rerun-if-changed={}", built.display());
    println!(
        "cargo:rerun-if-changed={}",
        sdk_package.join("package.json").display()
    );
    let kit = profile.join("ui");
    let _ = fs::remove_dir_all(&kit);
    if !built.is_dir() {
        println!(
            "cargo:warning=the app UI kit is not built ({} is missing); views get no kit",
            built.display()
        );
        return;
    }
    if let Err(e) = copy_kit(&built, &built, &kit) {
        println!("cargo:warning=the kit was not staged: {e}");
        return;
    }
    match sdk_entry(&sdk_package) {
        Ok(entry) => {
            println!("cargo:rerun-if-changed={}", entry.display());
            if let Err(e) = fs::copy(&entry, kit.join("mcp-apps.js")) {
                println!("cargo:warning=the MCP Apps SDK was not staged: {e}");
            }
        }
        Err(e) => println!("cargo:warning=the MCP Apps SDK was not staged: {e}"),
    }
}

/// Copies every sheet and font under `folder` into `kit`, keeping its path
/// below `root`.
fn copy_kit(root: &Path, folder: &Path, kit: &Path) -> std::io::Result<()> {
    for entry in fs::read_dir(folder)? {
        let path = entry?.path();
        if path.is_dir() {
            copy_kit(root, &path, kit)?;
            continue;
        }
        let name = path.to_string_lossy();
        if !(name.ends_with(".css") || name.ends_with(".woff2")) {
            continue;
        }
        let relative = path.strip_prefix(root).expect("a file lies under its root");
        let target = kit.join(relative);
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::copy(&path, &target)?;
    }
    Ok(())
}

/// The browser build the SDK package exports as `./app-with-deps`.
fn sdk_entry(package: &Path) -> Result<PathBuf, String> {
    let text = fs::read_to_string(package.join("package.json")).map_err(|e| e.to_string())?;
    let manifest: serde_json::Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
    let entry = manifest
        .get("exports")
        .and_then(|e| e.get("./app-with-deps"))
        .and_then(|e| e.get("default"))
        .and_then(serde_json::Value::as_str)
        .ok_or("the SDK exports no ./app-with-deps")?;
    Ok(package.join(entry))
}

fn fail(words: String) -> ! {
    panic!("esbuild {ESBUILD_VERSION}: {words}");
}

/// The archive of the target's package, downloaded once into the build's
/// folder and checked against its digest.
fn esbuild_archive(out: &Path, package: &str, digest: &str) -> Vec<u8> {
    let kept = out.join(format!("{package}-{ESBUILD_VERSION}.tgz"));
    let matches = |bytes: &[u8]| {
        base64::engine::general_purpose::STANDARD.encode(Sha512::digest(bytes)) == digest
    };
    if let Ok(bytes) = fs::read(&kept)
        && matches(&bytes)
    {
        return bytes;
    }
    let url =
        format!("https://registry.npmjs.org/@esbuild/{package}/-/{package}-{ESBUILD_VERSION}.tgz");
    let mut bytes = Vec::new();
    ureq::get(&url)
        .call()
        .unwrap_or_else(|e| fail(format!("{url}: {e}")))
        .into_reader()
        .read_to_end(&mut bytes)
        .unwrap_or_else(|e| fail(format!("{url}: {e}")));
    if !matches(&bytes) {
        fail(format!("{url} is not the archive npm records"));
    }
    fs::write(&kept, &bytes).unwrap_or_else(|e| fail(format!("{}: {e}", kept.display())));
    bytes
}

/// The program inside the package's archive.
fn esbuild_program(archive: &[u8], member: &str) -> Vec<u8> {
    let mut entries = tar::Archive::new(flate2::read::GzDecoder::new(archive));
    for entry in entries.entries().unwrap_or_else(|e| fail(e.to_string())) {
        let mut entry = entry.unwrap_or_else(|e| fail(e.to_string()));
        if entry.path().is_ok_and(|p| p == Path::new(member)) {
            let mut bytes = Vec::new();
            entry
                .read_to_end(&mut bytes)
                .unwrap_or_else(|e| fail(e.to_string()));
            return bytes;
        }
    }
    fail(format!("the archive holds no {member}"))
}

fn place_esbuild(out: &Path, profile: &Path) {
    let os = env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();
    let arch = env::var("CARGO_CFG_TARGET_ARCH").unwrap_or_default();
    let target = format!("{os}-{arch}");
    let Some((_, package, digest)) = ESBUILD_PACKAGES.iter().find(|(t, _, _)| *t == target) else {
        fail(format!("esbuild publishes no program for {target}"));
    };
    let (member, name) = if os == "windows" {
        ("package/esbuild.exe", "esbuild.exe")
    } else {
        ("package/bin/esbuild", "esbuild")
    };
    let bytes = esbuild_program(&esbuild_archive(out, package, digest), member);
    let placed = profile.join(name);
    if fs::read(&placed).ok().as_deref() != Some(bytes.as_slice()) {
        fs::write(&placed, &bytes).unwrap_or_else(|e| fail(format!("{}: {e}", placed.display())));
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&placed, fs::Permissions::from_mode(0o755));
    }
}
