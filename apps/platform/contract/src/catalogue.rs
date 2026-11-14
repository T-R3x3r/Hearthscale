//! What the routes of the installed apps answer beyond an app's record:
//! the leftovers of absent apps, an app's environment, projects, readers,
//! the Marketplace's catalogue, the calls the shell makes of an app's own
//! tools, the composer's `@` list and the files and links a window opens.

use std::collections::BTreeMap;

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_with::skip_serializing_none;

use crate::app::{APP_ID, Category, Enforcement, EnvironmentKind, PaymentKind};
use crate::schema::{JsNumber, True};
use crate::session::{Content, MentionItem, MountMode, Structured, ViewRef};

/// What an app the catalogue holds no more left on this machine.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct AppLeftover {
    pub id: String,
    /// The name the app's manifest gave when the person removed it; none
    /// for an app whose folder went another way.
    pub name: Option<String>,
    pub consent: bool,
    pub app_data: bool,
    pub grants: u64,
    pub level: bool,
    /// The app's secrets and sign-ins the keychain still holds.
    pub secrets: u64,
}

/// One folder or file an app's backend reaches, by the handle its channel
/// names.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Mount {
    pub handle: String,
    pub path: String,
    pub mode: MountMode,
}

/// The backend of an app that runs now.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct RunningHost {
    pub pid: u64,
    pub since: String,
}

/// `GET /apps/:id/environment`: the kind, what it enforces, the mounts a
/// backend gets now, the hosts the manifest declares, and the backend
/// that runs now.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct AppEnvironment {
    pub kind: EnvironmentKind,
    pub enforces: Enforcement,
    pub mounts: Vec<Mount>,
    pub network: Vec<String>,
    pub host: Option<RunningHost>,
    /// The bytes the app keeps on this computer: its data folder, its
    /// database included, and the assets it holds itself.
    pub space: u64,
}

/// A project: one folder under its app's workspace and the instructions
/// its sessions read.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct ProjectRecord {
    pub id: String,
    pub app: String,
    pub name: String,
    pub instructions: String,
    pub rank: JsNumber,
    pub created_at: String,
    pub folder: String,
}

/// One extension an enabled app's backend reads for the read tool.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ReaderClaim {
    pub app: String,
    pub format: String,
    pub extension: String,
    /// Whether the reader serves every app, through a `reader` grant.
    pub promoted: bool,
    /// Whether the app's backend has registered the reader right now.
    pub live: bool,
}

/// What a package holds, which decides how it installs: an app has a
/// surface, a connector holds nothing but one MCP server and the fields
/// that name and list it, and anything else is a headless app.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum ManifestKind {
    App,
    Headless,
    Connector,
}

/// A build on GitHub's runner that matched the asset.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct VerifiedBuild {
    /// The source repository, where it is public.
    pub repo: Option<String>,
    pub at: String,
}

/// Where a listing comes from.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct ListingSource {
    /// `owner/name` on GitHub.
    pub repo: String,
    pub publisher: String,
    pub first_published: String,
    pub verified: Option<VerifiedBuild>,
}

/// One tool a listing offers other apps, as the scan summarised it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ListedTool {
    pub name: String,
    pub title: String,
    pub summary: String,
    pub mutating: bool,
    pub outbound: bool,
}

/// The titles of the tools and the ask kinds a package declares, by the
/// names its facts carry, so a listing names each as the app's own page
/// does.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ListedTitles {
    pub tools: BTreeMap<String, String>,
    pub asks: BTreeMap<String, String>,
}

/// What a listing offers other apps: enough to index and suggest, never a
/// schema.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct MarketCapabilities {
    pub tools: Vec<ListedTool>,
}

/// The axes a theme's folder supplies.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct ThemeAxes {
    pub shape: bool,
    pub light: bool,
    pub dark: bool,
    pub icons: bool,
    pub font: bool,
}

/// The addresses of a listing's icon at the release tag: one picture for
/// both colour schemes, or one per scheme.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(untagged)]
pub enum ListedIcon {
    One(String),
    PerScheme(ListedIconPair),
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ListedIconPair {
    pub light: String,
    pub dark: String,
}

/// What every listed artifact carries: one release on the publisher's own
/// repository, and the pictures and text that live beside it at the
/// release tag.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct MarketArtifact {
    pub id: String,
    pub name: String,
    pub version: String,
    pub description: String,
    pub payment: PaymentKind,
    pub author: String,
    pub homepage: String,
    /// GitHub's SPDX id for the repository's licence, or "Other".
    pub license: String,
    /// The asset on the publisher's release.
    pub url: String,
    pub sha256: String,
    pub bytes: u64,
    pub icon: ListedIcon,
    /// The addresses of the pictures under `screenshots/` at the release
    /// tag, at most ten.
    pub screenshots: Vec<String>,
    /// The address of `cover.webp`, `cover.png` or `cover.jpg` at the
    /// release tag: the wide picture the listing wears where it is
    /// featured. Only a listing with one can be featured.
    pub cover: Option<String>,
    /// The address of the README at the release tag.
    pub readme: String,
    pub source: ListingSource,
    pub published_at: String,
    pub updated_at: String,
    /// Drawn large above the grid; written by an admin.
    pub featured: Option<True>,
    /// How many times GitHub served the listing's asset, over every
    /// release.
    pub downloads: u64,
    /// Absent while nobody has rated the listing.
    pub rating: Option<MarketRating>,
}

/// What the accounts that rated a listing gave it, out of five stars.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct MarketRating {
    /// The mean, to one decimal.
    #[schemars(range(min = 1, max = 5))]
    pub average: JsNumber,
    #[schemars(range(min = 1))]
    pub count: u32,
}

/// A package with an `app.json`: its artifact, the kind its manifest
/// makes, which decides how it installs, its manifest major, and every
/// consent fact the enable card asks for, so the listing cannot promise
/// less than the installer enables.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct MarketPackageEntry {
    #[serde(flatten)]
    pub artifact: MarketArtifact,
    pub kind: ManifestKind,
    /// The major of the app manifest format the package is built for.
    pub api: u32,
    /// The lowest Hearthscale version the package runs on, as its
    /// manifest names it.
    pub hearthscale: Option<String>,
    pub categories: Vec<Category>,
    pub facts: Vec<String>,
    pub titles: ListedTitles,
    pub capabilities: Option<MarketCapabilities>,
    /// The sample prompts of the manifest's `examples`, which the listing's
    /// page shows.
    pub examples: Option<Vec<String>>,
}

/// The kind of a theme's listing.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum ThemeKind {
    Theme,
}

/// A theme: a folder of sheets the client installs into its own themes
/// directory, with no facts and no api major.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct MarketThemeEntry {
    #[serde(flatten)]
    pub artifact: MarketArtifact,
    pub kind: ThemeKind,
    pub theme: ThemeAxes,
}

/// One row of the Marketplace's catalogue. Ids are global across the
/// kinds.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(untagged)]
pub enum MarketEntry {
    Package(MarketPackageEntry),
    Theme(MarketThemeEntry),
}

impl MarketEntry {
    pub fn artifact(&self) -> &MarketArtifact {
        match self {
            MarketEntry::Package(package) => &package.artifact,
            MarketEntry::Theme(theme) => &theme.artifact,
        }
    }
}

/// A theme's `manifest.json`: the id equals the folder's name, and the
/// version is semver, shown and never interpreted.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ThemeManifest {
    #[schemars(regex(pattern = APP_ID))]
    pub id: String,
    #[schemars(length(min = 1))]
    pub name: String,
    #[schemars(length(min = 1))]
    pub version: String,
    #[schemars(length(min = 1))]
    pub description: String,
    #[schemars(length(min = 1))]
    pub author: Option<String>,
    pub payment: Option<PaymentKind>,
}

/// What `GET /market` answers.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct MarketListing {
    pub entries: Vec<MarketEntry>,
    pub fetched_at: Option<String>,
    /// The ids this machine took from the catalogue.
    pub installed: Vec<String>,
}

/// What `POST /market/refresh` answers: 200 replaced the entries, 304
/// confirmed the ones in hand.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct MarketRefresh {
    #[schemars(extend("enum" = [200, 304]))]
    pub status: u16,
    pub fetched_at: String,
}

/// What a call the shell makes of an app's own tool answers a window: a
/// quick action of its rail button, or a button of its settings. `view`
/// names the view that renders the result.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct AppCallResult {
    pub content: Vec<Content>,
    pub structured: Option<Structured>,
    pub view: Option<ViewRef>,
}

/// The input of an app's mention tool: the words typed after `@`, empty
/// for none.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct MentionSearch {
    pub query: String,
}

/// The structured result of an app's mention tool.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct MentionResult {
    pub items: Vec<MentionItem>,
}

/// `GET /mentions?q=` answers one group per enabled app that declares
/// `mentions`, with the items its tool answered.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct MentionGroup {
    pub app: String,
    pub items: Vec<MentionItem>,
}

/// A file opened in an app, by an address only the host resolves.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct OpenedFile {
    pub name: String,
    pub resource_uri: String,
}

/// The body of `POST /opens`: a file by its absolute path on the
/// platform's machine, and the app to open it in when several enabled apps
/// open its extension.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct FileOpenRequest {
    pub path: String,
    pub app: Option<String>,
}

/// The body of `POST /opens/system`: a file or a folder the person opens
/// in the system's own program, by its absolute path on the platform's
/// machine; `app`, the app whose view opens it, which opens its own data
/// folder and the files in it.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct SystemOpen {
    pub path: String,
    pub app: Option<String>,
}

/// The body of `POST /opens/hand`: a view hands another app a file of a
/// folder or a file its app holds, by its absolute path on the platform's
/// machine, or an asset its app holds, to open in `surface`, or else in
/// the app's view surface that opens its kind. It answers the surface and
/// the file as that surface's view receives it. `POST /opens/hand/check`
/// takes the same body and answers the same, and hands nothing.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct HandRequest {
    pub app: String,
    pub surface: Option<String>,
    pub file: Option<String>,
    pub asset: Option<String>,
}

/// The body of `POST /opens/asset`: an asset the person opens in an app
/// whose view surface opens its kind, under the name the window shows it
/// by. It answers the surface and the file as that surface's view receives
/// it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct AssetOpen {
    pub asset: String,
    pub app: String,
    pub name: String,
}

/// The body of `POST /opens/picked`: files the person picked in the
/// system's dialog for an app, by their absolute paths on the platform's
/// machine. It answers each as an `OpenedFile` of that app.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct PickedFiles {
    pub app: String,
    pub paths: Vec<String>,
}

/// What `POST /opens` answers: the view surface that opens the file and
/// the file as that view receives it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct FileOpened {
    pub app: String,
    pub surface: String,
    pub file: OpenedFile,
}

/// What `POST /opens` answers when no enabled app opens the file.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct NoOpener {
    pub app: (),
}

/// What `POST /opens` answers.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(untagged)]
pub enum FileOpen {
    Opened(FileOpened),
    None(NoOpener),
}

/// What `POST /opens/link` answers for a link
/// `hearthscale://open?app=<id>&surface=<id>&path=<address>`.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct LinkOpen {
    pub app: String,
    pub surface: String,
    pub path: Option<String>,
}
