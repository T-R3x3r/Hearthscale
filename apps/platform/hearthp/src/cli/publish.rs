//! `hearthscale publish [dir]`: the release in one step. The folder is
//! packed; the commit is tagged with the version the manifests carry; the
//! branch and the tag are pushed; and the GitHub release that carries the
//! zips is created through the GitHub CLI signed in as the publisher. The
//! Marketplace lists a repository's latest release, so a release is what
//! publishing means.

use std::path::Path;
use std::process::{ExitCode, Stdio};

use toolkit::js;

use super::Outcome;
use super::pack::pack_folder;

/// Runs a program in a folder and answers its trimmed output; a program
/// that fails answers the words Node's `execFile` gives it. The arguments
/// reach the program as they are, with no shell to split them.
async fn run_in(cwd: &Path, program: &str, args: &[&str]) -> Result<String, String> {
    let line = std::iter::once(program)
        .chain(args.iter().copied())
        .collect::<Vec<_>>()
        .join(" ");
    let output = tokio::process::Command::new(program)
        .args(args)
        .current_dir(cwd)
        .stdin(Stdio::null())
        .output()
        .await
        .map_err(|e| match e.kind() {
            std::io::ErrorKind::NotFound => format!("spawn {program} ENOENT"),
            _ => e.to_string(),
        })?;
    if !output.status.success() {
        return Err(format!(
            "Command failed: {line}\n{}",
            String::from_utf8_lossy(&output.stderr)
        ));
    }
    Ok(js::trim(&String::from_utf8_lossy(&output.stdout)).to_string())
}

pub async fn publish(source: &Path) -> Outcome {
    run_in(source, "gh", &["--version"]).await.map_err(|_| {
        "publishing needs the GitHub CLI: install gh and run `gh auth login` first".to_string()
    })?;
    let root = run_in(source, "git", &["rev-parse", "--show-toplevel"]).await?;
    let root = Path::new(&root);
    let dirty = run_in(root, "git", &["status", "--porcelain"]).await?;
    if !dirty.is_empty() {
        return Err(format!(
            "the repository has uncommitted changes; commit them first:\n{dirty}"
        ));
    }
    let packed = pack_folder(source).await?;
    let tag = packed.tag.as_str();
    if !run_in(root, "git", &["tag", "--list", tag])
        .await?
        .is_empty()
    {
        return Err(format!(
            "the tag {tag} exists; raise the version in the manifest"
        ));
    }
    let branch = run_in(root, "git", &["rev-parse", "--abbrev-ref", "HEAD"]).await?;
    run_in(root, "git", &["push", "origin", &branch]).await?;
    run_in(root, "git", &["tag", "-a", tag, "-m", tag]).await?;
    run_in(root, "git", &["push", "origin", tag]).await?;
    let zips: Vec<String> = packed
        .zips
        .iter()
        .map(|zip| zip.to_string_lossy().into_owned())
        .collect();
    let notes = format!("Release {tag}.");
    let mut args = vec!["release", "create", tag];
    args.extend(zips.iter().map(String::as_str));
    args.extend(["--title", tag, "--notes", &notes]);
    let url = run_in(root, "gh", &args).await?;
    println!("published {url}");
    println!("the Marketplace reads it within five minutes");
    Ok(ExitCode::SUCCESS)
}
