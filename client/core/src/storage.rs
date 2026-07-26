//! Where the device token lives.
//!
//! The token is the device's whole identity: anything holding it can serve
//! inference as this Mac until the user unpairs. It therefore goes in the
//! macOS Keychain rather than a dotfile, and never into logs — the `Debug`
//! impl below is hand-written to keep it out of one.

use serde::{Deserialize, Serialize};
use uuid::Uuid;

/// What `/pair/poll` hands back on `complete`.
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceCredentials {
    pub device_id: Uuid,
    pub device_token: String,
}

impl std::fmt::Debug for DeviceCredentials {
    /// Redacted on purpose. A device token in a log or a crash report is a
    /// credential leak, and `{:?}` on a struct is the easiest way to cause one.
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("DeviceCredentials")
            .field("device_id", &self.device_id)
            .field("device_token", &"<redacted>")
            .finish()
    }
}

#[derive(Debug, thiserror::Error)]
pub enum StorageError {
    #[error("keychain: {0}")]
    Keychain(String),
    #[error("stored credentials are unreadable: {0}")]
    Corrupt(String),
    #[error("storage is only implemented for macOS")]
    UnsupportedPlatform,
}

/// Persistence for the device credentials.
///
/// `clear` must be as reliable as `save`: it is what runs when the broker
/// revokes this device (close 4401), and a token that survives revocation
/// would have the daemon rejected on every future launch with no way back
/// except deleting the Keychain entry by hand.
pub trait TokenStore: Send + Sync {
    fn load(&self) -> Result<Option<DeviceCredentials>, StorageError>;
    fn save(&self, credentials: &DeviceCredentials) -> Result<(), StorageError>;
    fn clear(&self) -> Result<(), StorageError>;
}

/// Keychain service name. Shared with the Tauri shell — both processes must
/// agree or the app would not see what `hearthd` paired.
pub const KEYCHAIN_SERVICE: &str = "com.hearthscale.hearth";
/// Account name within that service.
pub const KEYCHAIN_ACCOUNT: &str = "device-credentials";

/// The real store: a generic password item in the login keychain.
#[derive(Debug, Default, Clone, Copy)]
pub struct KeychainStore;

#[cfg(target_os = "macos")]
impl TokenStore for KeychainStore {
    fn load(&self) -> Result<Option<DeviceCredentials>, StorageError> {
        use security_framework::passwords::get_generic_password;

        match get_generic_password(KEYCHAIN_SERVICE, KEYCHAIN_ACCOUNT) {
            Ok(bytes) => {
                let credentials = serde_json::from_slice(&bytes)
                    .map_err(|err| StorageError::Corrupt(err.to_string()))?;
                Ok(Some(credentials))
            }
            // errSecItemNotFound: not an error, just an unpaired Mac.
            Err(err) if err.code() == -25300 => Ok(None),
            Err(err) => Err(StorageError::Keychain(err.to_string())),
        }
    }

    fn save(&self, credentials: &DeviceCredentials) -> Result<(), StorageError> {
        use security_framework::passwords::set_generic_password;

        let encoded =
            serde_json::to_vec(credentials).map_err(|err| StorageError::Corrupt(err.to_string()))?;
        set_generic_password(KEYCHAIN_SERVICE, KEYCHAIN_ACCOUNT, &encoded)
            .map_err(|err| StorageError::Keychain(err.to_string()))
    }

    fn clear(&self) -> Result<(), StorageError> {
        use security_framework::passwords::delete_generic_password;

        match delete_generic_password(KEYCHAIN_SERVICE, KEYCHAIN_ACCOUNT) {
            Ok(()) => Ok(()),
            // Already absent is the state `clear` is trying to reach.
            Err(err) if err.code() == -25300 => Ok(()),
            Err(err) => Err(StorageError::Keychain(err.to_string())),
        }
    }
}

#[cfg(not(target_os = "macos"))]
impl TokenStore for KeychainStore {
    fn load(&self) -> Result<Option<DeviceCredentials>, StorageError> {
        Err(StorageError::UnsupportedPlatform)
    }

    fn save(&self, _credentials: &DeviceCredentials) -> Result<(), StorageError> {
        Err(StorageError::UnsupportedPlatform)
    }

    fn clear(&self) -> Result<(), StorageError> {
        Err(StorageError::UnsupportedPlatform)
    }
}

/// In-process store. Tests, and `hearthd --ephemeral` for a run that must not
/// touch the user's Keychain.
#[derive(Debug, Default)]
pub struct MemoryStore {
    slot: std::sync::Mutex<Option<DeviceCredentials>>,
}

impl MemoryStore {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn seeded(credentials: DeviceCredentials) -> Self {
        Self { slot: std::sync::Mutex::new(Some(credentials)) }
    }
}

impl TokenStore for MemoryStore {
    fn load(&self) -> Result<Option<DeviceCredentials>, StorageError> {
        Ok(self.slot.lock().expect("storage mutex is never held across a panic").clone())
    }

    fn save(&self, credentials: &DeviceCredentials) -> Result<(), StorageError> {
        *self.slot.lock().expect("storage mutex is never held across a panic") =
            Some(credentials.clone());
        Ok(())
    }

    fn clear(&self) -> Result<(), StorageError> {
        *self.slot.lock().expect("storage mutex is never held across a panic") = None;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn credentials() -> DeviceCredentials {
        DeviceCredentials {
            device_id: Uuid::nil(),
            device_token: "tok_secret_value".into(),
        }
    }

    #[test]
    fn memory_store_round_trips() {
        let store = MemoryStore::new();
        assert!(store.load().unwrap().is_none());

        store.save(&credentials()).unwrap();
        assert_eq!(store.load().unwrap().unwrap().device_token, "tok_secret_value");

        store.clear().unwrap();
        assert!(store.load().unwrap().is_none(), "revocation must leave nothing behind");
    }

    #[test]
    fn clearing_twice_is_not_an_error() {
        // The revocation path may run after a previous clear; it must not fail.
        let store = MemoryStore::new();
        store.clear().unwrap();
        store.clear().unwrap();
    }

    #[test]
    fn debug_output_hides_the_token() {
        let rendered = format!("{:?}", credentials());
        assert!(!rendered.contains("tok_secret_value"), "token leaked into Debug: {rendered}");
        assert!(rendered.contains("<redacted>"));
    }
}
