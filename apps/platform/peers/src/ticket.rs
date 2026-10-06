//! A room's ticket: what the person passes on so another computer can
//! join. It names the room, its app, the secret the opener admits members
//! by, and where the opener's endpoint is reached.

use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use iroh::EndpointAddr;
use serde::{Deserialize, Serialize};

const PREFIX: &str = "hsroom";
const NOT_A_TICKET: &str = "this is not the ticket of a room";

#[derive(Serialize, Deserialize)]
pub struct Ticket {
    pub room: String,
    pub app: String,
    pub secret: String,
    pub addr: EndpointAddr,
}

impl Ticket {
    pub fn encode(&self) -> String {
        let json = serde_json::to_vec(self).expect("a ticket serializes");
        format!("{PREFIX}{}", URL_SAFE_NO_PAD.encode(json))
    }

    /// A ticket as the person pasted it, white space and line breaks in
    /// it left out.
    pub fn decode(text: &str) -> Result<Ticket, String> {
        let compact: String = text.chars().filter(|c| !c.is_whitespace()).collect();
        let body = compact.strip_prefix(PREFIX).ok_or(NOT_A_TICKET)?;
        let json = URL_SAFE_NO_PAD.decode(body).map_err(|_| NOT_A_TICKET)?;
        serde_json::from_slice(&json).map_err(|_| NOT_A_TICKET.to_string())
    }
}
