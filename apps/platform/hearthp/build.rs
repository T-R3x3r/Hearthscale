//! Places the kit every view loads beside the executable, as `ui/`: the
//! design system's sheets and fonts from `packages/ui/dist`, and the MCP
//! Apps SDK's browser build as `ui/mcp-apps.js`. The design system is
//! built by the workspace's `pnpm build`; a checkout without that build
//! stages no kit, says so, and the daemon then serves none.

use std::fs;
use std::path::{Path, PathBuf};

fn main() {
    let manifest_dir =
        PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").expect("cargo names the crate"));
    let repo = manifest_dir.join("../../..");
    let design = repo.join("packages/ui/dist");
    let sdk_package = repo.join("node_modules/@modelcontextprotocol/ext-apps");
    println!("cargo:rerun-if-changed={}", design.display());
    println!(
        "cargo:rerun-if-changed={}",
        sdk_package.join("package.json").display()
    );

    // OUT_DIR is `<target>/<profile>/build/<crate>-<hash>/out`; the
    // executable lies in `<target>/<profile>`.
    let out = PathBuf::from(std::env::var("OUT_DIR").expect("cargo names the output folder"));
    let Some(profile) = out.ancestors().nth(3) else {
        println!("cargo:warning=no profile folder above {}", out.display());
        return;
    };
    let kit = profile.join("ui");
    let _ = fs::remove_dir_all(&kit);
    if !design.is_dir() {
        println!(
            "cargo:warning=the design system is not built ({} is missing); views get no kit",
            design.display()
        );
        return;
    }
    if let Err(e) = copy_kit(&design, &design, &kit) {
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
