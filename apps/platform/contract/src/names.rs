//! The names the platform and every client on its computer agree on
//! outside the session API: the product's folder in the system's per-user
//! data, the platform's, the Server's and the shared folders in it, the
//! variable that moves the platform's, the discovery file, and the keychain
//! entries of the bootstrap token and of the inference token. `emit` writes
//! them into the TypeScript of `packages/contract`.

use serde_json::{Value, json};

/// The product's folder in the per-user data of Windows and macOS.
pub const PRODUCT_FOLDER: &str = "Hearthscale";
/// The product's folder in the XDG data home of Linux.
pub const PRODUCT_FOLDER_XDG: &str = "hearthscale";
/// The platform's folder in the product's.
pub const PLATFORM_FOLDER: &str = "platform";
/// The Server's folder in the product's.
pub const INFERENCE_FOLDER: &str = "inference";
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
/// The keychain entry of the inference token the Server mints.
pub const INFERENCE_SERVICE: &str = "hearthscale";
pub const INFERENCE_TOKEN_ACCOUNT: &str = "inference-token";

/// Every name, under the name TypeScript reads it by.
pub fn all() -> Value {
    json!({
        "productFolder": PRODUCT_FOLDER,
        "productFolderXdg": PRODUCT_FOLDER_XDG,
        "platformFolder": PLATFORM_FOLDER,
        "inferenceFolder": INFERENCE_FOLDER,
        "sharedFolder": SHARED_FOLDER,
        "dataRootVariable": DATA_ROOT_VARIABLE,
        "discoveryFile": DISCOVERY_FILE,
        "platformService": PLATFORM_SERVICE,
        "bootstrapAccount": BOOTSTRAP_ACCOUNT,
        "inferenceService": INFERENCE_SERVICE,
        "inferenceTokenAccount": INFERENCE_TOKEN_ACCOUNT,
    })
}
