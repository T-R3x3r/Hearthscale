//! The two push streams: the contract plane's `/control/events`, which a
//! granted peer may read, and `/local/events`, which carries host
//! administration such as a raised request to this computer and the peers
//! that manage the Server.

use serde::Serialize;
use tokio::sync::broadcast;

use crate::contract::ControlEvent;
use crate::knocks::Knock;

#[derive(Clone, Serialize)]
#[serde(tag = "type")]
pub enum LocalEvent {
    #[serde(rename = "peer/knock")]
    PeerKnock { knock: Knock },
    /// The knocks changed with no request raised.
    #[serde(rename = "knocks/changed")]
    KnocksChanged,
    #[serde(rename = "grants/changed")]
    GrantsChanged,
    /// A plan record was written or removed; readers fetch the plans.
    #[serde(rename = "plan/changed")]
    PlanChanged { digest: String },
    /// The usage data switch, the events not sent yet or the sent ones
    /// changed; readers fetch `/local/telemetry`.
    #[serde(rename = "telemetry/changed")]
    TelemetryChanged,
    /// The models folder, a move of it, or the words of a move that did
    /// not finish changed; readers fetch `/local/models/folder`.
    #[serde(rename = "models/folder")]
    ModelsFolder,
    #[serde(rename = "server/update")]
    ServerUpdate,
}

pub struct Events {
    pub control: broadcast::Sender<ControlEvent>,
    pub local: broadcast::Sender<LocalEvent>,
}

impl Default for Events {
    fn default() -> Events {
        Events {
            control: broadcast::channel(256).0,
            local: broadcast::channel(64).0,
        }
    }
}

impl Events {
    pub fn control(&self, event: ControlEvent) {
        let _ = self.control.send(event);
    }

    pub fn local(&self, event: LocalEvent) {
        let _ = self.local.send(event);
    }
}
