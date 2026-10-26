//! `hearthscale backup <file>` and `hearthscale restore <file>`: a profile
//! carried to another computer. Both run alone, never beside the daemon.
//! A backup is a gzipped tar of the data root without what belongs to this
//! computer or to one run: the daemon's discovery file and lock, its logs,
//! the programs and processes it ran, the Marketplace's staging, the
//! pairings, which name this computer's keys, and the switch that lets
//! paired computers control this one. Secrets stay in the OS
//! keychain and do not travel. A restore unpacks into an empty data root
//! only, and refuses a link or a path that leaves it.

use std::fs::{self, File};
use std::path::Path;
use std::process::ExitCode;

use contract::names::DISCOVERY_FILE;
use flate2::Compression;
use flate2::read::GzDecoder;
use flate2::write::GzEncoder;
use store::lock::DataRootLock;

use super::Outcome;
use crate::discovery::describe_holder;

/// What a backup leaves out, by its name in the data root.
const LEFT_OUT: [&str; 9] = [
    DISCOVERY_FILE,
    "hearthp.lock",
    "logs",
    "programs",
    "processes",
    "market-staging",
    "paired.json",
    "remotes.json",
    "remote-control.json",
];

fn lock(data_root: &Path, verb: &str) -> Result<DataRootLock, String> {
    DataRootLock::acquire(&data_root.join("hearthp.lock"), describe_holder(data_root))
        .map_err(|busy| format!("{}; stop it before {verb} runs", busy.holder))
}

pub fn backup(data_root: &Path, file: &Path) -> Outcome {
    if !data_root.join("format.json").exists() {
        return Err(format!(
            "{} is not a Hearthscale data root",
            data_root.display()
        ));
    }
    let target = toolkit::paths::resolve(file);
    if target.starts_with(data_root) {
        return Err("the backup cannot be written inside the data root it holds".into());
    }
    let held = lock(data_root, "backup")?;
    let written = write(data_root, &target);
    held.release();
    if written.is_err() {
        let _ = fs::remove_file(&target);
    }
    written?;
    println!(
        "{}: the profile of {}",
        target.display(),
        data_root.display()
    );
    Ok(ExitCode::SUCCESS)
}

fn write(data_root: &Path, target: &Path) -> Result<(), String> {
    let failed = |e: std::io::Error| format!("{}: {e}", target.display());
    let mut tar = tar::Builder::new(GzEncoder::new(
        File::create(target).map_err(failed)?,
        Compression::default(),
    ));
    tar.follow_symlinks(false);
    let mut names: Vec<_> = fs::read_dir(data_root)
        .map_err(|e| e.to_string())?
        .flatten()
        .map(|entry| entry.file_name())
        .filter(|name| !LEFT_OUT.contains(&name.to_string_lossy().as_ref()))
        .collect();
    names.sort();
    for name in names {
        let path = data_root.join(&name);
        if path.is_dir() {
            tar.append_dir_all(&name, &path).map_err(failed)?;
        } else {
            tar.append_path_with_name(&path, &name).map_err(failed)?;
        }
    }
    tar.into_inner().map_err(failed)?.finish().map_err(failed)?;
    Ok(())
}

pub fn restore(data_root: &Path, file: &Path) -> Outcome {
    let holds = fs::read_dir(data_root).is_ok_and(|mut entries| entries.next().is_some());
    if holds {
        return Err(format!(
            "{} holds a profile already; move it aside before a restore",
            data_root.display()
        ));
    }
    fs::create_dir_all(data_root).map_err(|e| format!("{}: {e}", data_root.display()))?;
    let held = lock(data_root, "restore")?;
    let unpacked = unpack(data_root, file);
    held.release();
    if let Err(words) = unpacked {
        let _ = fs::remove_dir_all(data_root);
        return Err(words);
    }
    println!(
        "{}: restored from {}. Sign in again to the providers, connectors and account it uses.",
        data_root.display(),
        file.display()
    );
    Ok(ExitCode::SUCCESS)
}

fn unpack(data_root: &Path, file: &Path) -> Result<(), String> {
    let failed = |e: std::io::Error| format!("{}: {e}", file.display());
    let mut archive = tar::Archive::new(GzDecoder::new(File::open(file).map_err(failed)?));
    for entry in archive.entries().map_err(failed)? {
        let mut entry = entry.map_err(failed)?;
        let kind = entry.header().entry_type();
        if kind.is_symlink() || kind.is_hard_link() {
            return Err(format!(
                "{} holds a link, which a profile never does",
                file.display()
            ));
        }
        if !entry.unpack_in(data_root).map_err(failed)? {
            return Err(format!(
                "{} names a path outside the data root",
                file.display()
            ));
        }
    }
    if !data_root.join("format.json").exists() {
        return Err(format!("{} holds no Hearthscale profile", file.display()));
    }
    Ok(())
}
