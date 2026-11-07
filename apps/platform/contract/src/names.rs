//! The names the platform and every client on its computer agree on
//! outside the session API: the product's folder in the system's per-user
//! data, the platform's and the shared folders in it, the variable that
//! moves the platform's, the discovery file, the keychain entry of the
//! bootstrap token, and the names of the account providers Hearthscale
//! names itself. `emit` writes them into the TypeScript of
//! `packages/contract`. The Server's folder and its inference token are
//! named by the inference half of that package.

use serde_json::{Value, json};

/// The product's folder in the per-user data of Windows and macOS.
pub const PRODUCT_FOLDER: &str = "Hearthscale";
/// The product's folder in the XDG data home of Linux.
pub const PRODUCT_FOLDER_XDG: &str = "hearthscale";
/// The platform's folder in the product's.
pub const PLATFORM_FOLDER: &str = "platform";
/// The folder in the product's of the settings every program of the
/// product reads: appearance, themes, fonts, icon sets and keybindings.
pub const SHARED_FOLDER: &str = "shared";
/// The variable that moves the platform's data root.
pub const DATA_ROOT_VARIABLE: &str = "HEARTHSCALE_DATA_ROOT";
/// The discovery file in the platform's data root.
pub const DISCOVERY_FILE: &str = "hearthp.json";
/// The keychain service of a data root's own secrets, which the root's path
/// follows in parentheses, and the account of the bootstrap token in it.
pub const PLATFORM_SERVICE: &str = "hearthscale-platform";
pub const BOOTSTRAP_ACCOUNT: &str = "bootstrap";

/// Every name, under the name TypeScript reads it by.
pub fn all() -> Value {
    json!({
        "productFolder": PRODUCT_FOLDER,
        "productFolderXdg": PRODUCT_FOLDER_XDG,
        "platformFolder": PLATFORM_FOLDER,
        "sharedFolder": SHARED_FOLDER,
        "dataRootVariable": DATA_ROOT_VARIABLE,
        "discoveryFile": DISCOVERY_FILE,
        "platformService": PLATFORM_SERVICE,
        "bootstrapAccount": BOOTSTRAP_ACCOUNT,
        "accelerator": crate::app::ACCELERATOR,
        "personKeys": crate::app::PERSON_KEYS,
        "accountProviders": crate::accounts::PROVIDERS
            .iter()
            .map(|p| (p.id.clone(), Value::String(p.name.clone())))
            .collect::<serde_json::Map<_, _>>(),
    })
}
