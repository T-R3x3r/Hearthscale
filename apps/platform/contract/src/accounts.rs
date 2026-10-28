//! The person's accounts with services: held by Hearthscale, never by an
//! app, and attached to apps one by one. A provider is a kind of account,
//! as data: one that signs in with OAuth on Hearthscale's own registration,
//! or one the person fills in, such as a mail server with its password.
//! Hearthscale names its own providers here; a package adds more in its
//! manifest's `providers`.

use std::sync::LazyLock;

use indexmap::IndexMap;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_with::skip_serializing_none;

use crate::app::NetworkEntry;

/// How an account proves itself: an OAuth sign-in, or fields the person
/// fills in, a password or a key among them.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum AccountKind {
    Oauth,
    Fields,
}

/// What a field of an account holds: words, a secret the keychain keeps,
/// a server as `host[:port]`, or an address whose host the account
/// reaches.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum AccountFieldKind {
    Text,
    Secret,
    Host,
    Url,
}

/// One field of an account the person fills in. The first `text` field
/// names the account.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct AccountField {
    #[schemars(regex(pattern = r"^[a-z][a-zA-Z0-9]*$"))]
    pub name: String,
    #[schemars(length(min = 1))]
    pub label: String,
    pub kind: AccountFieldKind,
    /// The person may leave it empty.
    pub optional: Option<bool>,
}

/// Where an OAuth account signs in: the issuer's endpoints, the client
/// the service registered for Hearthscale, the scopes every sign-in asks
/// for, the OpenID Connect `userinfo` address that names the account, and
/// the service's own fields on the authorization address, such as
/// `access_type`.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ProviderOAuth {
    pub issuer: String,
    pub authorization: String,
    pub token: String,
    pub revocation: Option<String>,
    pub userinfo: String,
    pub client_id: String,
    /// For a service that demands one even from a desktop client, where
    /// it is no secret.
    pub client_secret: Option<String>,
    pub scopes: Vec<String>,
    pub params: Option<IndexMap<String, String>>,
}

/// A kind of account. `hosts` are the servers every account of it
/// reaches; a `host` or `url` field adds its own.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct AccountProvider {
    #[schemars(regex(pattern = r"^[a-z0-9][a-z0-9-]*$"))]
    pub id: String,
    #[schemars(length(min = 1))]
    pub name: String,
    pub kind: AccountKind,
    pub oauth: Option<ProviderOAuth>,
    pub fields: Option<Vec<AccountField>>,
    pub hosts: Vec<NetworkEntry>,
}

/// An account an app's manifest uses: the provider, the OAuth scopes the
/// app asks for beyond the provider's own, and why, as the person reads
/// it on the enable card and the account card.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct AccountNeed {
    #[schemars(regex(pattern = r"^[a-z0-9][a-z0-9-]*$"))]
    pub provider: String,
    pub scopes: Option<Vec<String>>,
    pub purpose: String,
}

/// One account as the platform keeps it: the values of its fields that
/// are not secret. Its secrets and its tokens stay in the keychain.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    pub id: String,
    pub provider: String,
    pub name: String,
    pub created_at: String,
    pub fields: IndexMap<String, String>,
}

/// One account as a window lists it: the apps it is attached to, those
/// of them whose sign-in ended and needs a new one, and the servers it
/// reaches.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct AccountListing {
    pub id: String,
    pub provider: String,
    pub provider_name: String,
    pub name: String,
    pub apps: Vec<String>,
    pub lapsed: Vec<String>,
    pub hosts: Vec<String>,
}

/// An account as an app it is attached to reads it: its kind, its name,
/// the servers it reaches, and whether the app's sign-in of it ended and
/// needs a new one. No other app's use of it shows.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct AppAccount {
    pub id: String,
    pub provider: String,
    pub provider_name: String,
    pub name: String,
    pub hosts: Vec<String>,
    pub lapsed: bool,
}

/// What an app reads of an account attached to it: an access token the
/// platform refreshes, or the fields, its secrets included.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum AccountCredential {
    #[serde(rename_all = "camelCase")]
    Oauth {
        access_token: String,
    },
    Fields {
        fields: IndexMap<String, String>,
    },
}

/// The providers Hearthscale names itself.
pub static PROVIDERS: LazyLock<Vec<AccountProvider>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("providers.json"))
        .expect("the built-in account providers parse")
});
