//! `hearthscale backup <file>` and `hearthscale restore [--replace] <file>`:
//! a profile carried to another computer. Both run alone, never beside the
//! daemon. A backup is a gzipped tar of two folders: `platform`, the data
//! root, and `shared`, the settings every Hearthscale program of this user
//! reads (appearance, themes, fonts, icon sets, keybindings and the
//! client's other choices). Neither carries a secret or what belongs to
//! this computer, links included: a link names a place on this computer,
//! and the daemon makes its own again where it needs them, such as a
//! connector's `node_modules`. Secrets stay in the OS keychain. A restore
//! unpacks into an empty data root, or with `--replace` puts the profile
//! there aside first; once the whole backup unpacked, it writes the shared
//! settings over the ones there. It refuses a link or a path that leaves
//! the two folders.

use std::fs::{self, File};
use std::io::ErrorKind;
use std::path::{Component, Path, PathBuf};
use std::process::ExitCode;

use contract::names::{DISCOVERY_FILE, PLATFORM_FOLDER, SHARED_FOLDER};
use flate2::Compression;
use flate2::read::GzDecoder;
use flate2::write::GzEncoder;
use store::lock::DataRootLock;
use toolkit::files::atomic_write_with;
use toolkit::paths::{is_inside, is_within};

use super::Outcome;
use crate::discovery::describe_holder;

/// What a backup leaves out of the data root, by name: the daemon's
/// discovery file and lock, its logs, the programs and processes it ran,
/// the apps' Python environments, made over this device's Python, the
/// Marketplace's staging, the pairings and the switch that lets paired
/// devices control this one, the model API's switch, which opens a port on
/// this device, with the ids it gave out, which name this device's
/// pairings, the companion reading, the room memberships and the inbound
/// triggers, which hold this device's keys and secrets, the Server render
/// jobs it follows, and the log of its sensors' uses.
const LEFT_OUT: [&str; 17] = [
    DISCOVERY_FILE,
    "hearthp.lock",
    "hearthp.lock-journal",
    "logs",
    "programs",
    "processes",
    "python",
    "market-staging",
    "paired.json",
    "remotes.json",
    "remote-control.json",
    "model-api.json",
    "companion.json",
    "rooms.json",
    "triggers.json",
    "renders.json",
    "sensors.jsonl",
];

/// What a backup leaves out of the shared folder: the themes' staging, the
/// walkthroughs this install finished and whether its Server starts with
/// the client.
const SHARED_LEFT_OUT: [&str; 3] = [".theme-staging", "onboarding.json", "server-startup.json"];

fn lock(data_root: &Path, verb: &str) -> Result<DataRootLock, String> {
    DataRootLock::acquire(&data_root.join("hearthp.lock"), describe_holder(data_root)).map_err(
        |busy| {
            format!(
                "{}; stop it with `hearthscale stop` before {verb} runs",
                busy.holder
            )
        },
    )
}

pub fn backup(data_root: &Path, shared: &Path, file: &Path) -> Outcome {
    if !data_root.join("format.json").exists() {
        return Err(format!(
            "{} is not a Hearthscale data root",
            data_root.display()
        ));
    }
    if is_inside(file, data_root) || is_inside(file, shared) {
        return Err("the backup cannot be written inside the folders it holds".into());
    }
    let held = lock(data_root, "backup")?;
    let written = write(data_root, shared, file);
    held.release();
    written?;
    println!(
        "{}: the profile of {} and the settings of {}",
        file.display(),
        data_root.display(),
        shared.display()
    );
    Ok(ExitCode::SUCCESS)
}

fn write(data_root: &Path, shared: &Path, target: &Path) -> Result<(), String> {
    atomic_write_with(target, |file| {
        let mut tar = tar::Builder::new(GzEncoder::new(file, Compression::default()));
        add(&mut tar, data_root, Path::new(PLATFORM_FOLDER), &LEFT_OUT)?;
        if shared.is_dir() {
            add(&mut tar, shared, Path::new(SHARED_FOLDER), &SHARED_LEFT_OUT)?;
        }
        tar.into_inner()?.finish()?;
        Ok(())
    })
    .map_err(|e| format!("{}: {e}", target.display()))
}

/// The entries of a folder under `part` in the archive, but the ones left
/// out and every link.
fn add(
    tar: &mut tar::Builder<GzEncoder<&mut File>>,
    folder: &Path,
    part: &Path,
    left_out: &[&str],
) -> std::io::Result<()> {
    let mut names: Vec<_> = fs::read_dir(folder)?
        .flatten()
        .map(|entry| entry.file_name())
        .filter(|name| !left_out.contains(&name.to_string_lossy().as_ref()))
        .collect();
    names.sort();
    for name in names {
        let path = folder.join(&name);
        let inside = part.join(&name);
        let kind = fs::symlink_metadata(&path)?.file_type();
        if kind.is_symlink() {
            continue;
        }
        if kind.is_dir() {
            tar.append_dir(&inside, &path)?;
            add(tar, &path, &inside, &[])?;
        } else {
            tar.append_path_with_name(&path, &inside)?;
        }
    }
    Ok(())
}

pub fn restore(data_root: &Path, shared: &Path, file: &Path, replace: bool) -> Outcome {
    if is_inside(file, data_root) {
        return Err("the backup cannot be read from inside the data root it restores".into());
    }
    let holds = match fs::read_dir(data_root) {
        Ok(mut entries) => entries.next().is_some(),
        Err(e) if e.kind() == ErrorKind::NotFound => false,
        Err(e) => return Err(format!("{}: {e}", data_root.display())),
    };
    if holds && !replace {
        return Err(format!(
            "{} holds a profile already; `hearthscale restore --replace <file>` puts it aside and restores",
            data_root.display()
        ));
    }
    let aside = if holds {
        lock(data_root, "restore")?.release();
        let aside = aside_of(data_root);
        fs::rename(data_root, &aside).map_err(|e| format!("{}: {e}", data_root.display()))?;
        Some(aside)
    } else {
        None
    };
    let staged = staging_of(shared);
    let _ = fs::remove_dir_all(&staged);
    let restored = fs::create_dir_all(data_root)
        .map_err(|e| format!("{}: {e}", data_root.display()))
        .and_then(|()| lock(data_root, "restore"))
        .and_then(|held| {
            let unpacked = unpack(data_root, &staged, file);
            held.release();
            unpacked
        })
        .and_then(|()| {
            if !staged.is_dir() {
                return Ok(());
            }
            merge(&staged, shared, shared)
        });
    let _ = fs::remove_dir_all(&staged);
    if let Err(words) = restored {
        let _ = fs::remove_dir_all(data_root);
        if let Some(aside) = &aside {
            let _ = fs::rename(aside, data_root);
        }
        return Err(words);
    }
    println!(
        "{}: restored from {}. Sign in again to the providers, connectors and account it uses.",
        data_root.display(),
        file.display()
    );
    if let Some(aside) = aside {
        println!("The profile that stood there is in {}.", aside.display());
    }
    Ok(ExitCode::SUCCESS)
}

/// A free name beside the data root for the profile a restore replaces.
fn aside_of(data_root: &Path) -> PathBuf {
    let name = data_root
        .file_name()
        .map_or_else(|| PLATFORM_FOLDER.into(), |n| n.to_string_lossy());
    let mut path = data_root.with_file_name(format!("{name}.before-restore"));
    let mut n = 1;
    while path.exists() {
        n += 1;
        path = data_root.with_file_name(format!("{name}.before-restore-{n}"));
    }
    path
}

/// The folder beside the shared folder that a restore unpacks its shared
/// settings into.
fn staging_of(shared: &Path) -> PathBuf {
    let name = shared
        .file_name()
        .map_or_else(|| SHARED_FOLDER.into(), |n| n.to_string_lossy());
    shared.with_file_name(format!("{name}.restoring"))
}

/// Moves the entries of `from` into `to`, each file in place of the one of
/// its name there; the other entries of `to` stay. A path that a link
/// inside `root` leads out of it is refused.
fn merge(from: &Path, to: &Path, root: &Path) -> Result<(), String> {
    let failed = |path: &Path, e: std::io::Error| format!("{}: {e}", path.display());
    fs::create_dir_all(to).map_err(|e| failed(to, e))?;
    for entry in fs::read_dir(from).map_err(|e| failed(from, e))? {
        let entry = entry.map_err(|e| failed(from, e))?;
        let target = to.join(entry.file_name());
        if !is_within(&target, root) {
            return Err(format!(
                "{} leads out of {}",
                target.display(),
                root.display()
            ));
        }
        if entry.file_type().map_err(|e| failed(&target, e))?.is_dir() {
            merge(&entry.path(), &target, root)?;
        } else {
            fs::rename(entry.path(), &target).map_err(|e| failed(&target, e))?;
        }
    }
    Ok(())
}

/// Where an entry of a backup goes: under `platform` into the data root,
/// under `shared` into the folder the shared settings are staged in; none
/// for any other path, for one that climbs out of its folder, for a part
/// with a drive or a stream (`C:`, `notes:hidden`), and for one that a link
/// in the folder leads out of it.
fn placed(name: &Path, data_root: &Path, shared: &Path) -> Option<PathBuf> {
    let mut parts = name.components().filter(|c| *c != Component::CurDir);
    let root = match parts.next()? {
        Component::Normal(first) if first == PLATFORM_FOLDER => data_root,
        Component::Normal(first) if first == SHARED_FOLDER => shared,
        _ => return None,
    };
    let mut out = root.to_path_buf();
    for part in parts {
        let Component::Normal(part) = part else {
            return None;
        };
        if part.to_string_lossy().contains(':') {
            return None;
        }
        out.push(part);
    }
    is_within(&out, root).then_some(out)
}

fn unpack(data_root: &Path, shared: &Path, file: &Path) -> Result<(), String> {
    let failed = |e: std::io::Error| format!("{}: {e}", file.display());
    let mut archive = tar::Archive::new(GzDecoder::new(File::open(file).map_err(failed)?));
    for entry in archive.entries().map_err(failed)? {
        let mut entry = entry.map_err(failed)?;
        let kind = entry.header().entry_type();
        if !kind.is_file() && !kind.is_dir() {
            return Err(format!(
                "{} holds a link or another entry that is neither a file nor a folder, which a profile never does",
                file.display()
            ));
        }
        let name = entry.path().map_err(failed)?.into_owned();
        let Some(target) = placed(&name, data_root, shared) else {
            return Err(format!(
                "{} names a path outside the data root and the shared folder",
                file.display()
            ));
        };
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(failed)?;
        }
        entry.unpack(&target).map_err(failed)?;
    }
    if !data_root.join("format.json").exists() {
        return Err(format!("{} holds no Hearthscale profile", file.display()));
    }
    Ok(())
}
