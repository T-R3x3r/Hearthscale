//! The outlet: what leaves a turn besides its log, the frames every
//! attached window reads, and the assets that hold bytes.

use contract::asset::{Asset, AssetOwner};
use contract::events::PlatformEvent;

pub trait Outlet: Send + Sync {
    /// Tells the attached windows.
    fn emit(&self, event: PlatformEvent);
    /// Keeps bytes as an asset an owner holds a reference to.
    fn publish(
        &self,
        bytes: &[u8],
        media_type: &str,
        owner: &AssetOwner,
        name: Option<&str>,
    ) -> Result<Asset, String>;
    /// An asset and the references to it.
    fn asset(&self, id: &str) -> Option<Asset>;
    /// Whether an owner holds a reference to an asset.
    fn held(&self, id: &str, owner: &AssetOwner) -> bool;
    /// The bytes of an asset.
    fn read(&self, id: &str) -> Result<Vec<u8>, String>;
}
