//! A room's ticket: what the person passes on so another computer can
//! join. It is a `hearthscale://join` link, which the client opens in its
//! join sheet with the ticket filled in: the link names the room's app and
//! carries the room, the secret the opener admits members by, and where
//! the opener's endpoint is reached.

use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use iroh::EndpointAddr;
use serde::{Deserialize, Serialize};
use url::Url;

const SCHEME: &str = "hearthscale";
const HOST: &str = "join";
const NOT_A_TICKET: &str = "this is not the ticket of a room";

pub struct Ticket {
    pub room: String,
    pub app: String,
    pub secret: String,
    pub addr: EndpointAddr,
}

/// The part of a ticket the link carries as one value.
#[derive(Serialize, Deserialize)]
struct Carried {
    room: String,
    secret: String,
    addr: EndpointAddr,
}

impl Ticket {
    pub fn encode(&self) -> String {
        let carried = Carried {
            room: self.room.clone(),
            secret: self.secret.clone(),
            addr: self.addr.clone(),
        };
        let json = serde_json::to_vec(&carried).expect("a ticket serializes");
        let mut link = Url::parse(&format!("{SCHEME}://{HOST}")).expect("the link's base parses");
        link.query_pairs_mut()
            .append_pair("app", &self.app)
            .append_pair("ticket", &URL_SAFE_NO_PAD.encode(json));
        link.into()
    }

    /// A ticket as the person pasted it, white space and line breaks in
    /// it left out.
    pub fn decode(text: &str) -> Result<Ticket, String> {
        let compact: String = text.chars().filter(|c| !c.is_whitespace()).collect();
        let link = Url::parse(&compact).map_err(|_| NOT_A_TICKET)?;
        if link.scheme() != SCHEME || link.host_str() != Some(HOST) {
            return Err(NOT_A_TICKET.into());
        }
        let value = |name: &str| {
            link.query_pairs()
                .find(|(key, _)| key == name)
                .map(|(_, value)| value.into_owned())
        };
        let (Some(app), Some(carried)) = (value("app"), value("ticket")) else {
            return Err(NOT_A_TICKET.into());
        };
        let json = URL_SAFE_NO_PAD.decode(carried).map_err(|_| NOT_A_TICKET)?;
        let carried: Carried = serde_json::from_slice(&json).map_err(|_| NOT_A_TICKET)?;
        Ok(Ticket {
            room: carried.room,
            app,
            secret: carried.secret,
            addr: carried.addr,
        })
    }
}
