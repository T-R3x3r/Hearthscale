//! What leaves a turn besides its log, as the platform carries it: the
//! frames go to the event bus, and the bytes to the asset store.

use std::sync::Arc;

use api::events::EventBus;
use contract::asset::{Asset, AssetOwner};
use contract::events::PlatformEvent;
use store::assets::AssetStore;

pub struct Outlet {
    pub events: Arc<EventBus>,
    pub assets: Arc<AssetStore>,
}

impl ports::outlet::Outlet for Outlet {
    fn emit(&self, event: PlatformEvent) {
        self.events.emit(event);
    }

    fn publish(
        &self,
        bytes: &[u8],
        media_type: &str,
        owner: &AssetOwner,
        name: Option<&str>,
    ) -> Result<Asset, String> {
        self.assets
            .publish(bytes, media_type, owner, name)
            .map_err(|e| e.to_string())
    }

    fn asset(&self, id: &str) -> Option<Asset> {
        self.assets.get(id).ok().flatten()
    }

    fn held(&self, id: &str, owner: &AssetOwner) -> bool {
        self.assets.held(id, owner).unwrap_or(false)
    }

    fn read(&self, id: &str) -> Result<Vec<u8>, String> {
        std::fs::read(self.assets.path(id)).map_err(|e| e.to_string())
    }
}
