//! User-controlled availability settings.
//!
//! These are deliberately stored beside the model catalog rather than in the
//! Keychain: they are not secrets, and reading them must never produce an
//! authentication prompt while the app is starting in the background.

use std::fmt;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Preferences {
    pub keep_awake: bool,
    pub launch_at_login: bool,
}

impl Default for Preferences {
    fn default() -> Self {
        Self { keep_awake: true, launch_at_login: true }
    }
}

#[derive(Debug)]
pub enum PreferencesError {
    Io(std::io::Error),
    Json(serde_json::Error),
}

impl fmt::Display for PreferencesError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Io(error) => write!(formatter, "{error}"),
            Self::Json(error) => write!(formatter, "{error}"),
        }
    }
}

impl std::error::Error for PreferencesError {}

impl From<std::io::Error> for PreferencesError {
    fn from(error: std::io::Error) -> Self {
        Self::Io(error)
    }
}

impl From<serde_json::Error> for PreferencesError {
    fn from(error: serde_json::Error) -> Self {
        Self::Json(error)
    }
}

#[derive(Debug, Clone)]
pub struct PreferencesStore {
    path: PathBuf,
}

impl PreferencesStore {
    pub fn new(path: PathBuf) -> Self {
        Self { path }
    }

    /// `None` means this Mac has never completed setup with a version that
    /// records preferences. Paired Macs still get the defaults and materialise
    /// the file on launch, which makes this a migration rather than a reset.
    pub fn load(&self) -> Result<Option<Preferences>, PreferencesError> {
        match std::fs::read(&self.path) {
            Ok(bytes) => Ok(Some(serde_json::from_slice(&bytes)?)),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(error) => Err(error.into()),
        }
    }

    /// Replace the whole tiny document atomically. A crash can leave the
    /// `.tmp` file behind, but never a half-written live preferences file.
    pub fn save(&self, preferences: Preferences) -> Result<(), PreferencesError> {
        if let Some(parent) = self.path.parent() {
            std::fs::create_dir_all(parent)?;
        }

        let mut encoded = serde_json::to_vec_pretty(&preferences)?;
        encoded.push(b'\n');

        let temporary = temporary_path(&self.path);
        std::fs::write(&temporary, encoded)?;
        std::fs::rename(temporary, &self.path)?;
        Ok(())
    }
}

fn temporary_path(path: &Path) -> PathBuf {
    let mut name = path.as_os_str().to_owned();
    name.push(".tmp");
    PathBuf::from(name)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn availability_defaults_are_on() {
        assert_eq!(Preferences::default(), Preferences { keep_awake: true, launch_at_login: true });
    }

    #[test]
    fn missing_file_is_distinct_from_saved_defaults() {
        let temp = tempfile::tempdir().unwrap();
        let store = PreferencesStore::new(temp.path().join("preferences.json"));
        assert_eq!(store.load().unwrap(), None);

        store.save(Preferences::default()).unwrap();
        assert_eq!(store.load().unwrap(), Some(Preferences::default()));
    }

    #[test]
    fn choices_round_trip() {
        let temp = tempfile::tempdir().unwrap();
        let store = PreferencesStore::new(temp.path().join("nested/preferences.json"));
        let preferences = Preferences { keep_awake: false, launch_at_login: false };

        store.save(Preferences::default()).unwrap();
        store.save(preferences).unwrap();
        assert_eq!(store.load().unwrap(), Some(preferences));
        assert!(!temporary_path(&temp.path().join("nested/preferences.json")).exists());
    }

    #[test]
    fn an_unreadable_file_is_an_error_not_a_missing_one() {
        // The distinction is load-bearing: `None` means "never set up" and is
        // safe to write defaults over, while `Err` means the user's real
        // choices are unknown. Collapsing the two turned both features back on
        // — and re-created the LaunchAgent — for anyone who had turned them
        // off, after a single bad write.
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("preferences.json");
        std::fs::write(&path, b"{\"keep_awake\": tru").unwrap();

        let store = PreferencesStore::new(path);
        assert!(matches!(store.load(), Err(PreferencesError::Json(_))));
    }

    #[test]
    fn a_new_setting_defaults_on_for_an_older_file() {
        let preferences: Preferences = serde_json::from_str(r#"{"keep_awake":false}"#).unwrap();
        assert_eq!(preferences, Preferences { keep_awake: false, launch_at_login: true });
    }
}
