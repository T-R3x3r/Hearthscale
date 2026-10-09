//! The rooms this platform joined, kept in its data root so that it joins
//! them again after a restart: each one's app, its ticket and the key of
//! the member's endpoint, so that the member comes back under the same id.
//! A place goes when the member leaves, when the opener ends the room, and
//! when the app stops.

use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use iroh::SecretKey;
use serde::{Deserialize, Serialize};
use toolkit::files::atomic_write;
use toolkit::locked;

/// One room this platform is a member of.
#[derive(Clone, Serialize, Deserialize)]
pub struct Place {
    pub room: String,
    pub app: String,
    pub ticket: String,
    key: String,
}

impl Place {
    pub fn new(room: &str, app: &str, ticket: &str, key: &SecretKey) -> Place {
        Place {
            room: room.to_string(),
            app: app.to_string(),
            ticket: ticket.to_string(),
            key: URL_SAFE_NO_PAD.encode(key.to_bytes()),
        }
    }

    pub fn key(&self) -> Option<SecretKey> {
        let bytes: [u8; 32] = URL_SAFE_NO_PAD.decode(&self.key).ok()?.try_into().ok()?;
        Some(SecretKey::from_bytes(&bytes))
    }
}

pub struct Kept {
    file: PathBuf,
    places: Mutex<Vec<Place>>,
}

impl Kept {
    /// The places the file holds, none before the first join; a file that
    /// does not read holds none, and the words say why.
    pub fn load(file: PathBuf) -> (Kept, Option<String>) {
        let (places, problem) = match fs::read(&file) {
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => (Vec::new(), None),
            Err(e) => (Vec::new(), Some(e.to_string())),
            Ok(bytes) => match serde_json::from_slice(&bytes) {
                Ok(places) => (places, None),
                Err(e) => (Vec::new(), Some(e.to_string())),
            },
        };
        let problem =
            problem.map(|why| format!("the rooms file {} did not read: {why}", file.display()));
        let kept = Kept {
            file,
            places: Mutex::new(places),
        };
        (kept, problem)
    }

    pub fn all(&self) -> Vec<Place> {
        locked(&self.places).clone()
    }

    pub fn keep(&self, place: Place) -> Result<(), String> {
        let mut places = locked(&self.places);
        places.retain(|p| p.room != place.room);
        places.push(place);
        self.write(&places)
    }

    /// Forgets the place in a room; a room this platform opened has none.
    pub fn forget(&self, room: &str) -> Result<(), String> {
        let mut places = locked(&self.places);
        let before = places.len();
        places.retain(|p| p.room != room);
        if places.len() == before {
            return Ok(());
        }
        self.write(&places)
    }

    fn write(&self, places: &[Place]) -> Result<(), String> {
        let json = serde_json::to_vec_pretty(places).map_err(|e| e.to_string())?;
        atomic_write(&self.file, &json).map_err(|e| {
            format!(
                "the rooms file {} was not written: {e}",
                self.file.display()
            )
        })
    }
}
