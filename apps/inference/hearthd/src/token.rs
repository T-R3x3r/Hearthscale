//! The one bearer token a loopback caller presents, minted at first run
//! and held by the operating system: the keychain on Windows and macOS,
//! and on Linux an owner-only file under the data root, because a headless
//! box has no Secret Service to answer.

use anyhow::{Context, Result};

fn mint() -> String {
    hex::encode(rand::random::<[u8; 32]>())
}

#[cfg(target_os = "linux")]
pub fn token() -> Result<String> {
    use crate::contract::INFERENCE_TOKEN_FILE;
    use std::os::unix::fs::PermissionsExt;
    let path = crate::paths::data_dir().join(INFERENCE_TOKEN_FILE);
    if let Ok(text) = std::fs::read_to_string(&path) {
        let text = text.trim().to_string();
        if !text.is_empty() {
            return Ok(text);
        }
    }
    let token = mint();
    std::fs::write(&path, &token).context("writing the token file")?;
    std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600))?;
    Ok(token)
}

#[cfg(not(target_os = "linux"))]
pub fn token() -> Result<String> {
    use crate::contract::{INFERENCE_TOKEN_ACCOUNT, INFERENCE_TOKEN_SERVICE};
    let entry = keyring::Entry::new(INFERENCE_TOKEN_SERVICE, INFERENCE_TOKEN_ACCOUNT)
        .context("keychain entry")?;
    match entry.get_password() {
        Ok(token) if !token.is_empty() => Ok(token),
        _ => {
            let token = mint();
            entry
                .set_password(&token)
                .context("writing the token to the keychain")?;
            Ok(token)
        }
    }
}
