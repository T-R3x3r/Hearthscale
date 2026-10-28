//! The whole sound of a capture with `keep`, written as it comes to a WAV
//! file in `recordings` of the data root, which lies on the assets'
//! volume, and published as one of the app's assets when the capture
//! ends. A recording a past run left there belongs to no capture.

use std::fs::{self, File};
use std::io::{Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use contract::asset::{AssetOwner, AssetOwnerKind};
use store::assets::AssetStore;

/// The rate every sound part comes at: 16 kHz mono 16-bit PCM.
pub const RATE: u32 = 16_000;

/// The size of a WAV file's header.
const HEADER: u64 = 44;

/// The most sound a WAV file's 32-bit sizes hold, about 37 hours.
const MOST_BYTES: u64 = u32::MAX as u64 - HEADER;

pub struct Recording {
    pub app: String,
    path: PathBuf,
    file: File,
    bytes: u64,
}

/// What a part does to a recording.
pub enum Recorded {
    Written,
    /// The recording holds what a WAV file can hold; the part is not in it.
    Full,
}

/// Clears what a past run left in the folder.
pub fn clear(dir: &Path) {
    let _ = fs::remove_dir_all(dir);
}

impl Recording {
    /// A recording of a capture, in a file of its own under `dir`.
    pub fn start(dir: &Path, capture: &str, app: &str) -> std::io::Result<Recording> {
        fs::create_dir_all(dir)?;
        let path = dir.join(format!("{capture}.wav"));
        let mut file = File::create(&path)?;
        file.write_all(&header(0))?;
        Ok(Recording {
            app: app.to_string(),
            path,
            file,
            bytes: 0,
        })
    }

    /// Adds a part's sound, 16-bit PCM in base64.
    pub fn add(&mut self, pcm: &str) -> Result<Recorded, String> {
        let bytes = STANDARD
            .decode(pcm)
            .map_err(|_| "a sound part is not base64".to_string())?;
        if self.bytes + bytes.len() as u64 > MOST_BYTES {
            return Ok(Recorded::Full);
        }
        self.file
            .write_all(&bytes)
            .map_err(|e| format!("the recording could not be written: {e}"))?;
        self.bytes += bytes.len() as u64;
        Ok(Recorded::Written)
    }

    /// Completes the file's header and publishes it as the app's asset;
    /// answers the asset's id.
    pub fn keep(mut self, assets: &AssetStore, capture: &str) -> Result<String, String> {
        let written = self
            .file
            .seek(SeekFrom::Start(0))
            .and_then(|_| self.file.write_all(&header(self.bytes)))
            .and_then(|()| self.file.sync_all());
        drop(self.file);
        if let Err(e) = written {
            let _ = fs::remove_file(&self.path);
            return Err(format!("the recording could not be written: {e}"));
        }
        let owner = AssetOwner {
            kind: AssetOwnerKind::App,
            id: self.app,
        };
        assets
            .publish_file(
                &self.path,
                "audio/wav",
                &owner,
                Some(&format!("{capture}.wav")),
            )
            .map(|asset| asset.id)
            .map_err(|e| e.to_string())
    }

    /// Removes the recording.
    pub fn discard(self) {
        drop(self.file);
        let _ = fs::remove_file(&self.path);
    }
}

/// The header of a mono 16-bit PCM WAV file at [`RATE`] holding `bytes`
/// of sound.
fn header(bytes: u64) -> [u8; HEADER as usize] {
    let data = bytes as u32;
    let mut head = [0u8; HEADER as usize];
    head[0..4].copy_from_slice(b"RIFF");
    head[4..8].copy_from_slice(&(data + 36).to_le_bytes());
    head[8..12].copy_from_slice(b"WAVE");
    head[12..16].copy_from_slice(b"fmt ");
    head[16..20].copy_from_slice(&16u32.to_le_bytes());
    head[20..22].copy_from_slice(&1u16.to_le_bytes());
    head[22..24].copy_from_slice(&1u16.to_le_bytes());
    head[24..28].copy_from_slice(&RATE.to_le_bytes());
    head[28..32].copy_from_slice(&(RATE * 2).to_le_bytes());
    head[32..34].copy_from_slice(&2u16.to_le_bytes());
    head[34..36].copy_from_slice(&16u16.to_le_bytes());
    head[36..40].copy_from_slice(b"data");
    head[40..44].copy_from_slice(&data.to_le_bytes());
    head
}
