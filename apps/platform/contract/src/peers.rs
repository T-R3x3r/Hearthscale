//! Rooms: an app on this platform and the same app on other computers,
//! joined by a ticket the person passes on, exchanging the messages the
//! app defines and nothing else.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// The most bytes one message's `data` takes as JSON text.
pub const PEER_MESSAGE_BYTES: usize = 64 * 1024;

/// One room an app of this platform is in. A member is a platform in the
/// room, named by its peer id, which is new for each room.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Room {
    /// The same on every member's platform.
    pub id: String,
    pub app: String,
    /// What a person pastes on another computer to join the room.
    pub ticket: String,
    /// This platform's peer id in the room.
    pub me: String,
    /// The member that opened the room: the room ends when it leaves.
    pub opener: String,
    /// The other members, in the order they came.
    pub peers: Vec<String>,
}
