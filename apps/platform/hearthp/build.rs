//! Places esbuild beside `hearthp`, where `pack` and `dev` run it to
//! bundle an app's own sources: the program esbuild publishes on npm for
//! the build's target, of the one version the CLI speaks, checked against
//! the digest npm records for it. The download is kept in the build's own
//! folder, so a build fetches it once.

use std::env;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};

use base64::Engine;
use sha2::{Digest, Sha512};

const VERSION: &str = "0.24.2";

/// The npm package of each target esbuild publishes a program for, with
/// the SHA-512 digest npm records for its archive.
const PACKAGES: [(&str, &str, &str); 6] = [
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

fn fail(words: String) -> ! {
    panic!("esbuild {VERSION}: {words}");
}

/// The archive of the target's package, downloaded once into the build's
/// folder and checked against its digest.
fn archive(out: &Path, package: &str, digest: &str) -> Vec<u8> {
    let kept = out.join(format!("{package}-{VERSION}.tgz"));
    let matches = |bytes: &[u8]| {
        base64::engine::general_purpose::STANDARD.encode(Sha512::digest(bytes)) == digest
    };
    if let Ok(bytes) = fs::read(&kept)
        && matches(&bytes)
    {
        return bytes;
    }
    let url = format!("https://registry.npmjs.org/@esbuild/{package}/-/{package}-{VERSION}.tgz");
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
fn program(archive: &[u8], member: &str) -> Vec<u8> {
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

fn main() {
    println!("cargo:rerun-if-changed=build.rs");
    let os = env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();
    let arch = env::var("CARGO_CFG_TARGET_ARCH").unwrap_or_default();
    let target = format!("{os}-{arch}");
    let Some((_, package, digest)) = PACKAGES.iter().find(|(t, _, _)| *t == target) else {
        fail(format!("esbuild publishes no program for {target}"));
    };
    let out = PathBuf::from(env::var("OUT_DIR").expect("cargo sets OUT_DIR"));
    let (member, name) = if os == "windows" {
        ("package/esbuild.exe", "esbuild.exe")
    } else {
        ("package/bin/esbuild", "esbuild")
    };
    let bytes = program(&archive(&out, package, digest), member);
    // OUT_DIR is `<profile>/build/<crate>-<hash>/out`; the binary lands in
    // `<profile>`.
    let profile = out
        .ancestors()
        .nth(3)
        .unwrap_or_else(|| fail(format!("{} has no profile folder", out.display())));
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
