//! The global sequence with a durable home: `<data>/seq` holds the highest
//! value that may have been allocated, fsynced once per block of 1,000, and
//! boot starts after the last allocated block. Gaps are harmless to a
//! cursor; reuse is not: `seq` never decreases across a restart.

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};

use crate::{Error, Result};
use toolkit::files::sync_folder;
use toolkit::ids::random_hex;

const BLOCK: u64 = 1000;

pub struct Sequence {
    file: PathBuf,
    next: u64,
    ceiling: u64,
}

impl Sequence {
    /// An existing file that holds no number is refused rather than read as
    /// zero, because a restart from zero would reuse every cursor.
    pub fn open(file: &Path) -> Result<Sequence> {
        let mut reserved = 0;
        if file.exists() {
            let raw = fs::read_to_string(file)?;
            let text = raw.trim();
            reserved = text.parse::<u64>().map_err(|_| {
                Error::Message(format!(
                    "{} holds \"{text}\", not a sequence number",
                    file.display()
                ))
            })?;
        }
        Ok(Sequence {
            file: file.to_path_buf(),
            next: reserved + 1,
            ceiling: reserved,
        })
    }

    /// The highest allocated value so far.
    pub fn current(&self) -> u64 {
        self.next - 1
    }

    pub fn allocate(&mut self) -> Result<u64> {
        if self.next > self.ceiling {
            let ceiling = self.next + BLOCK - 1;
            self.save(ceiling)?;
            self.ceiling = ceiling;
        }
        let value = self.next;
        self.next += 1;
        Ok(value)
    }

    /// Writes a ceiling to a file beside the sequence file and renames it
    /// over, so a write that fails or a crash leaves the old ceiling.
    fn save(&self, ceiling: u64) -> Result<()> {
        let folder = self.file.parent().unwrap_or(Path::new("."));
        let name = self
            .file
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default();
        let temp = folder.join(format!(".{name}.{}.tmp", random_hex(4)));
        let written = (|| -> std::io::Result<()> {
            let mut file = OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&temp)?;
            file.write_all(ceiling.to_string().as_bytes())?;
            file.sync_all()?;
            drop(file);
            fs::rename(&temp, &self.file)
        })();
        if let Err(e) = written {
            let _ = fs::remove_file(&temp);
            return Err(e.into());
        }
        sync_folder(folder);
        Ok(())
    }
}
