//! The secret stores: the OS keychain (Credential Manager, Keychain, Secret
//! Service), one service for the platform's own secrets and one for the
//! apps', each namespaced by data root so a scratch daemon and a real one
//! keep separate entries. Secrets never live in plain files. A Windows
//! credential holds at most 1280 UTF-16 units, so a longer value is kept in
//! parts: the account holds the first, and `part<n>:<account>` the rest,
//! on every system alike.

use std::collections::HashMap;
use std::path::Path;
use std::sync::{Mutex, Once};
use std::time::Duration;

use contract::names::PLATFORM_SERVICE;
use keyring::Entry;
use toolkit::ids::random_hex;

/// The most UTF-16 units one part holds.
const PART: usize = 1280;

/// How often a delete looks whether the credential went, and deletes it again.
const DELETE_LOOK: Duration = Duration::from_millis(50);
const DELETE_LOOKS: usize = 20;

pub type Result<T> = std::result::Result<T, keyring::Error>;

fn part_account(account: &str, n: usize) -> String {
    format!("part{n}:{account}")
}

/// The number and the account of a continuation part's name, or none.
fn continuation(name: &str) -> Option<(usize, &str)> {
    let (digits, account) = name.strip_prefix("part")?.split_once(':')?;
    if digits.is_empty() || !digits.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    Some((digits.parse().ok()?, account))
}

/// Whether a part is full, so a next part may follow it: a cut before the
/// second half of a surrogate pair leaves a full part one unit short.
fn full(part: &str) -> bool {
    part.encode_utf16().count() >= PART - 1
}

/// A value cut into parts, never between the two halves of a surrogate
/// pair.
fn parts(value: &str) -> Vec<String> {
    let units: Vec<u16> = value.encode_utf16().collect();
    let mut out = Vec::new();
    let mut at = 0;
    while at < units.len() {
        let mut end = (at + PART).min(units.len());
        if end < units.len() && (0xd800..=0xdbff).contains(&units[end - 1]) {
            end -= 1;
        }
        out.push(String::from_utf16_lossy(&units[at..end]));
        at = end;
    }
    if out.is_empty() {
        out.push(String::new());
    }
    out
}

pub struct KeychainStore {
    service: String,
}

impl KeychainStore {
    pub fn new(service: String) -> KeychainStore {
        KeychainStore { service }
    }

    fn entry(&self, account: &str) -> Result<Entry> {
        static KWALLET: Once = Once::new();
        KWALLET.call_once(start_kwallet_service);
        Entry::new(&self.service, account)
    }

    /// The accounts this service holds whose name starts with the prefix.
    pub fn accounts(&self, prefix: &str) -> Result<Vec<String>> {
        Ok(listed_accounts(&self.service)?
            .into_iter()
            .filter(|account| account.starts_with(prefix) && continuation(account).is_none())
            .collect())
    }

    pub fn get(&self, account: &str) -> Result<Option<String>> {
        let Some(first) = self.head(account)? else {
            return Ok(None);
        };
        let mut value = first.clone();
        let mut part = first;
        let mut n = 1;
        while full(&part) {
            match password(&self.entry(&part_account(account, n))?)? {
                Some(next) => {
                    value.push_str(&next);
                    part = next;
                }
                None => break,
            }
            n += 1;
        }
        Ok(Some(value))
    }

    pub fn set(&self, account: &str, value: &str) -> Result<()> {
        let before = self.head(account)?;
        let cut = parts(value);
        self.entry(account)?.set_password(&cut[0])?;
        for (n, part) in cut.iter().enumerate().skip(1) {
            self.entry(&part_account(account, n))?.set_password(part)?;
        }
        if before.as_deref().is_some_and(full) {
            self.drop_parts(account, cut.len())?;
        }
        Ok(())
    }

    /// Deletes a secret and answers once the keychain no longer shows it:
    /// Windows' credential manager can show a deleted credential for some
    /// milliseconds more, and can lose a delete while others use it.
    pub fn delete(&self, account: &str) -> Result<()> {
        let before = self.head(account)?;
        self.delete_part(account)?;
        if before.as_deref().is_some_and(full) {
            self.drop_parts(account, 1)?;
        }
        for _ in 0..DELETE_LOOKS {
            if self.head(account)?.is_none() {
                return Ok(());
            }
            std::thread::sleep(DELETE_LOOK);
            self.delete_part(account)?;
        }
        Err(keyring::Error::PlatformFailure(
            "the credential stays after its delete".into(),
        ))
    }

    /// Deletes one part; a part that never existed deletes to the same end
    /// state.
    fn delete_part(&self, account: &str) -> Result<()> {
        match self.entry(account)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(e),
        }
    }

    /// The first part of an account's value, or none.
    fn head(&self, account: &str) -> Result<Option<String>> {
        password(&self.entry(account)?)
    }

    /// Deletes the parts of an account from the `from`th on, which a longer
    /// value before this one left, found by listing the service so a gap in
    /// the numbers hides none. The listing reads every secret of the
    /// service, so it runs only when the value before held a full first
    /// part, which alone can have more.
    fn drop_parts(&self, account: &str, from: usize) -> Result<()> {
        for name in listed_accounts(&self.service)? {
            if let Some((n, of)) = continuation(&name)
                && n >= from
                && of == account
            {
                self.delete_part(&name)?;
            }
        }
        Ok(())
    }
}

fn password(entry: &Entry) -> Result<Option<String>> {
    match entry.get_password() {
        Ok(value) => Ok(Some(value)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e),
    }
}

/// Every account a keychain service holds: on Windows the generic
/// credentials whose target ends in `.<service>`, by their user name;
/// elsewhere the items the store finds by the service.
fn listed_accounts(service: &str) -> Result<Vec<String>> {
    if Entry::store_status().is_err() {
        return Err(keyring::Error::NoDefaultStore);
    }
    let mut accounts = Vec::new();
    if cfg!(windows) {
        let suffix = format!(".{service}");
        for entry in keyring_core::Entry::search(&HashMap::new())? {
            let attributes = entry.get_attributes()?;
            if attributes
                .get("target_name")
                .is_some_and(|t| t.ends_with(&suffix))
                && let Some(user) = attributes.get("username")
            {
                accounts.push(user.clone());
            }
        }
    } else {
        for entry in keyring_core::Entry::search(&HashMap::from([("service", service)]))? {
            match entry.get_specifiers() {
                Some((_, user)) => accounts.push(user),
                None => {
                    if let Some(user) = entry.get_attributes()?.remove("username") {
                        accounts.push(user);
                    }
                }
            }
        }
    }
    Ok(accounts)
}

/// The keychain service the platform's own secrets live under.
pub fn platform_service(data_root: &Path) -> String {
    format!("{PLATFORM_SERVICE} ({})", data_root.display())
}

pub fn platform_secrets(data_root: &Path) -> KeychainStore {
    KeychainStore::new(platform_service(data_root))
}

/// Held while a key is read or minted, so two first uses mint one key.
static MINTING: Mutex<()> = Mutex::new(());

/// A key of 32 bytes as hex under `name`, minted on first use.
fn minted(store: &KeychainStore, name: &str) -> Result<String> {
    let _held = MINTING.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(held) = store.get(name)? {
        return Ok(held);
    }
    let minted = random_hex(32);
    store.set(name, &minted)?;
    Ok(minted)
}

/// The machine's one iroh identity as its 32 bytes, minted on first use
/// and kept in the platform's keychain: the dialer that reaches a paired
/// Server and the account link both sign with it.
pub fn iroh_secret(store: &KeychainStore) -> std::result::Result<[u8; 32], String> {
    hex_key(store, "iroh-secret")
}

/// An iroh key of the platform as its 32 bytes, minted on first use and
/// kept as hex under `name`.
pub fn hex_key(store: &KeychainStore, name: &str) -> std::result::Result<[u8; 32], String> {
    let hex = minted(store, name).map_err(|e| e.to_string())?;
    toolkit::ids::from_hex(&hex)
        .and_then(|bytes| bytes.try_into().ok())
        .ok_or_else(|| format!("the keychain's {name} is not 32 bytes of hex"))
}

/// The keychain the apps' secrets live under: an app's secrets under
/// `app:<id>/secret/<name>`.
pub fn apps_secrets(data_root: &Path) -> KeychainStore {
    KeychainStore::new(format!("hearthscale-apps ({})", data_root.display()))
}

/// Starts KWallet's Secret Service, which D-Bus starts only by its own name and which
/// is not running until something asks. A desktop without it answers an error here,
/// and its own Secret Service answers the keychain.
fn start_kwallet_service() {
    if cfg!(target_os = "linux") {
        let _ = std::process::Command::new("busctl")
            .args([
                "--user",
                "call",
                "org.freedesktop.DBus",
                "/org/freedesktop/DBus",
                "org.freedesktop.DBus",
                "StartServiceByName",
                "su",
                "org.kde.secretservicecompat",
                "0",
            ])
            .output();
    }
}

/// A keychain that answers at all, checked once at boot: a headless Linux
/// with no Secret Service refuses to start and says so, because there is
/// no plaintext token file.
pub fn check_keychain(store: &KeychainStore) -> std::result::Result<(), String> {
    store.get("probe").map(|_| ()).map_err(|e| {
        format!(
            "the OS keychain does not answer ({e}); Hearthscale keeps its tokens there and nowhere else"
        )
    })
}
