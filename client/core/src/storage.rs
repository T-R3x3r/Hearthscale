//! Where the device token lives.
//!
//! The token is the device's whole identity: anything holding it can serve
//! inference as this machine until the user unpairs. It therefore goes in the
//! platform credential store — the macOS Keychain, the Windows Credential
//! Manager — rather than a dotfile, and never into logs; the `Debug` impl
//! below is hand-written to keep it out of one.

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
    #[error("credential manager: {0}")]
    CredentialManager(String),
    #[error("stored credentials are unreadable: {0}")]
    Corrupt(String),
    #[error("no credential store is implemented for this platform")]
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

        let encoded = serde_json::to_vec(credentials)
            .map_err(|err| StorageError::Corrupt(err.to_string()))?;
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

/// The real store on Windows: a generic credential in the per-user Credential
/// Manager. Unlike the Keychain there is no code-identity ACL on the entry
/// (`SHORTCUTS.md` §8.12 has no Windows analogue): any process in the user's
/// session can read it, which is the platform's model, and the entry is
/// inspectable with `cmdkey /list`.
#[derive(Debug, Clone)]
pub struct CredentialManagerStore {
    /// The credential's `TargetName`. Overridable so tests never touch the
    /// entry a real pairing wrote. Only the Windows impl reads it; the stub
    /// on other platforms answers `UnsupportedPlatform` without looking.
    #[cfg_attr(not(windows), allow(dead_code))]
    target: String,
}

impl CredentialManagerStore {
    pub fn new() -> Self {
        // Service and account fused, mirroring the Keychain pair.
        Self { target: format!("{KEYCHAIN_SERVICE}/{KEYCHAIN_ACCOUNT}") }
    }

    pub fn with_target(target: impl Into<String>) -> Self {
        Self { target: target.into() }
    }
}

impl Default for CredentialManagerStore {
    fn default() -> Self {
        Self::new()
    }
}

/// UTF-16 with the terminating NUL, the shape every `W` API wants.
#[cfg(windows)]
fn wide(value: &str) -> Vec<u16> {
    value.encode_utf16().chain(std::iter::once(0)).collect()
}

#[cfg(windows)]
impl TokenStore for CredentialManagerStore {
    fn load(&self) -> Result<Option<DeviceCredentials>, StorageError> {
        use windows_sys::Win32::Foundation::ERROR_NOT_FOUND;
        use windows_sys::Win32::Security::Credentials::{
            CredFree, CredReadW, CREDENTIALW, CRED_TYPE_GENERIC,
        };

        let target = wide(&self.target);
        let mut credential: *mut CREDENTIALW = std::ptr::null_mut();

        // SAFETY: `target` is NUL-terminated and outlives the call; the
        // returned allocation is freed with `CredFree` on the success path.
        let ok = unsafe { CredReadW(target.as_ptr(), CRED_TYPE_GENERIC, 0, &mut credential) };
        if ok == 0 {
            let error = std::io::Error::last_os_error();
            // ERROR_NOT_FOUND: not an error, just an unpaired PC — the
            // errSecItemNotFound analogue.
            return if error.raw_os_error() == Some(ERROR_NOT_FOUND as i32) {
                Ok(None)
            } else {
                Err(StorageError::CredentialManager(error.to_string()))
            };
        }

        // SAFETY: `CredReadW` succeeded, so `credential` points at a valid
        // CREDENTIALW whose blob pointer/size pair describe its own bytes.
        let bytes = unsafe {
            let entry = &*credential;
            std::slice::from_raw_parts(entry.CredentialBlob, entry.CredentialBlobSize as usize)
                .to_vec()
        };
        // SAFETY: freeing exactly what `CredReadW` allocated, once.
        unsafe { CredFree(credential.cast()) };

        let credentials =
            serde_json::from_slice(&bytes).map_err(|err| StorageError::Corrupt(err.to_string()))?;
        Ok(Some(credentials))
    }

    fn save(&self, credentials: &DeviceCredentials) -> Result<(), StorageError> {
        use windows_sys::Win32::Foundation::FILETIME;
        use windows_sys::Win32::Security::Credentials::{
            CredWriteW, CREDENTIALW, CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC,
        };

        let encoded = serde_json::to_vec(credentials)
            .map_err(|err| StorageError::Corrupt(err.to_string()))?;

        let mut target = wide(&self.target);
        let mut username = wide(KEYCHAIN_ACCOUNT);
        // Despite the name, LOCAL_MACHINE persistence is still a per-user
        // entry — it means "survives logoff", as opposed to SESSION.
        let entry = CREDENTIALW {
            Flags: 0,
            Type: CRED_TYPE_GENERIC,
            TargetName: target.as_mut_ptr(),
            Comment: std::ptr::null_mut(),
            LastWritten: FILETIME { dwLowDateTime: 0, dwHighDateTime: 0 },
            CredentialBlobSize: encoded.len() as u32,
            CredentialBlob: encoded.as_ptr().cast_mut(),
            Persist: CRED_PERSIST_LOCAL_MACHINE,
            AttributeCount: 0,
            Attributes: std::ptr::null_mut(),
            TargetAlias: std::ptr::null_mut(),
            UserName: username.as_mut_ptr(),
        };

        // SAFETY: every pointer in `entry` is valid for the duration of the
        // call; `CredWriteW` copies what it needs before returning.
        let ok = unsafe { CredWriteW(&entry, 0) };
        if ok == 0 {
            return Err(StorageError::CredentialManager(
                std::io::Error::last_os_error().to_string(),
            ));
        }
        Ok(())
    }

    fn clear(&self) -> Result<(), StorageError> {
        use windows_sys::Win32::Foundation::ERROR_NOT_FOUND;
        use windows_sys::Win32::Security::Credentials::{CredDeleteW, CRED_TYPE_GENERIC};

        let target = wide(&self.target);
        // SAFETY: `target` is NUL-terminated and outlives the call.
        let ok = unsafe { CredDeleteW(target.as_ptr(), CRED_TYPE_GENERIC, 0) };
        if ok == 0 {
            let error = std::io::Error::last_os_error();
            // Already absent is the state `clear` is trying to reach.
            if error.raw_os_error() != Some(ERROR_NOT_FOUND as i32) {
                return Err(StorageError::CredentialManager(error.to_string()));
            }
        }
        Ok(())
    }
}

#[cfg(not(windows))]
impl TokenStore for CredentialManagerStore {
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

/// The platform's credential store: Keychain on macOS, Credential Manager on
/// Windows, and elsewhere a stub whose every call reports
/// `UnsupportedPlatform`. The one place the choice is made — `hearthd` and
/// the shell must agree, or the app would not see what `hearthd` paired.
pub fn system_store() -> std::sync::Arc<dyn TokenStore> {
    #[cfg(windows)]
    {
        std::sync::Arc::new(CredentialManagerStore::new())
    }
    #[cfg(not(windows))]
    {
        std::sync::Arc::new(KeychainStore)
    }
}

/// In-process store. Tests, and `hearthd --ephemeral` for a run that must not
/// touch the user's credential store.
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
        DeviceCredentials { device_id: Uuid::nil(), device_token: "tok_secret_value".into() }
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

    /// Against the real Credential Manager, under a test-only target name so
    /// `cargo test` can never disturb a real pairing. The twin of the
    /// `MemoryStore` round-trip, proving the Win32 plumbing end to end.
    #[cfg(windows)]
    #[test]
    fn credential_manager_round_trips() {
        let store = CredentialManagerStore::with_target(format!(
            "com.hearthscale.hearth-test/{}",
            std::process::id()
        ));
        // A leftover from a crashed previous run must not fail this one.
        store.clear().unwrap();

        assert!(store.load().unwrap().is_none());

        store.save(&credentials()).unwrap();
        let loaded = store.load().unwrap().expect("saved credentials load back");
        assert_eq!(loaded, credentials());

        store.clear().unwrap();
        assert!(store.load().unwrap().is_none(), "revocation must leave nothing behind");
        store.clear().expect("clearing twice is not an error");
    }
}
