//! The pages queue: the pages of a file that hold no text, such as scans,
//! go to the device's vision model as pictures, and what it copies out
//! becomes their passages. Where that model runs on a graphics card the
//! queue reads every place in the background; on a processor alone, only
//! the places the person asks for. A page whose picture cannot be read
//! stays listed as a page with no text, with why. The queue waits as the
//! others do.

use std::sync::Weak;
use std::time::Duration;

use base64::Engine;
use contract::models::Priority;
use extract::Format;
use ports::CancellationToken;
use sha2::{Digest, Sha256};

use crate::Index;
use crate::files::Scan;
use crate::passages::{self, PageText, Passage};
use crate::words::{header_of, passage_hash};

/// How long the queue waits for work before it looks again.
const IDLE: Duration = Duration::from_secs(600);

/// Why a page's picture is not read.
pub(crate) const NO_READER: &str = "No vision model reads pages on this device.";

pub(crate) async fn run(index: Weak<Index>) {
    let never = CancellationToken::new();
    loop {
        let Some(me) = index.upgrade() else {
            return;
        };
        me.unpaused().await;
        let next = match me.models.page_reader() {
            Some(reader) if reader.graphics => me
                .files
                .next_scan(None)
                .map(|scan| scan.map(|scan| (scan, Priority::Batch))),
            Some(_) => me.asked_scan(),
            None => Ok(None),
        };
        match next {
            Ok(Some((scan, priority))) => me.scan(scan, priority, &never).await,
            Ok(None) => {
                let _ = tokio::time::timeout(IDLE, me.scans.notified()).await;
            }
            Err(e) => {
                me.warn(&e);
                let _ = tokio::time::timeout(IDLE, me.scans.notified()).await;
            }
        }
    }
}

impl Index {
    /// The person asks for the pages with no text of a place to be read,
    /// also those tried before; answers whether there is such a place.
    pub fn read_pages(&self, place: &str) -> Result<bool, String> {
        if self.places.get(place).is_none() {
            return Ok(false);
        }
        self.files.rescan(place)?;
        self.live().scans_asked.insert(place.to_string());
        self.scans.notify_one();
        Ok(true)
    }

    /// The next file of a place the person asked for; a place with none
    /// left is no longer asked for.
    fn asked_scan(&self) -> Result<Option<(Scan, Priority)>, String> {
        let asked: Vec<String> = self.live().scans_asked.iter().cloned().collect();
        for place in asked {
            match self.files.next_scan(Some(&place))? {
                Some(scan) => return Ok(Some((scan, Priority::Interactive))),
                None => {
                    self.live().scans_asked.remove(&place);
                }
            }
        }
        Ok(None)
    }

    /// Reads the pictures of one file's pages with no text.
    async fn scan(&self, scan: Scan, priority: Priority, cancel: &CancellationToken) {
        let path = scan.path();
        self.live().reading = Some(path.clone());
        self.changed_now();
        let Ok(bytes) = tokio::fs::read(&path).await else {
            self.mark(&scan, &[], &scan.blank, "");
            return;
        };
        if Sha256::digest(&bytes).as_slice() != scan.hash.as_slice() {
            self.words.notify_one();
            self.mark(&scan, &[], &scan.blank, "");
            return;
        }
        let Some(format) = Format::of(&scan.name) else {
            self.mark(&scan, &[], &scan.blank, "");
            return;
        };
        let labels: Vec<Option<String>> = match format.pages(&bytes).await {
            Ok(pages) => pages.into_iter().map(|page| page.label).collect(),
            Err(_) => Vec::new(),
        };
        let mut read: Vec<(u32, String)> = Vec::new();
        let mut left = Vec::new();
        let mut why = Vec::new();
        for page in &scan.blank {
            match self
                .read_picture(format, &bytes, *page, priority, cancel)
                .await
            {
                Ok(text) => read.push((*page, text)),
                Err(reason) => {
                    left.push(*page);
                    why.push(reason);
                }
            }
        }
        let texts: Vec<PageText<'_>> = read
            .iter()
            .map(|(page, text)| PageText {
                number: Some(*page),
                label: labels
                    .get(*page as usize - 1)
                    .and_then(|label| label.as_deref()),
                text,
            })
            .collect();
        let kept: Vec<(Passage, String, Vec<u8>)> = passages::cut(&texts)
            .into_iter()
            .map(|passage| {
                let header = header_of(
                    &scan.name,
                    &scan.folder,
                    &passage.heading,
                    passage.label.as_deref(),
                );
                let hash = passage_hash(&header, &passage.text);
                (passage, header, hash)
            })
            .collect();
        why.dedup();
        self.mark(&scan, &kept, &left, &why.join(" "));
        self.meanings.notify_one();
    }

    /// The text the vision model copies out of one page's picture, or why
    /// there is none.
    pub(crate) async fn read_picture(
        &self,
        format: Format,
        bytes: &[u8],
        page: u32,
        priority: Priority,
        cancel: &CancellationToken,
    ) -> Result<String, String> {
        let picture = format
            .picture(bytes, page as usize)
            .await
            .map_err(|e| format!("The picture of page {page} could not be read: {e}."))?
            .ok_or_else(|| format!("Page {page} holds no picture."))?;
        let image = base64::engine::general_purpose::STANDARD
            .decode(&picture.data)
            .map_err(|e| format!("The picture of page {page} could not be read: {e}."))?;
        let text = self
            .models
            .read_page(&image, &picture.media_type, priority, cancel)
            .await
            .map_err(|e| format!("The vision model could not read page {page}: {e}."))?
            .ok_or(NO_READER)?;
        if text.trim().is_empty() {
            return Err(format!("The vision model found no text on page {page}."));
        }
        Ok(text)
    }

    fn mark(&self, scan: &Scan, passages: &[(Passage, String, Vec<u8>)], left: &[u32], why: &str) {
        match self.files.scanned(scan.id, &scan.hash, passages, left, why) {
            Ok(true) => self.refill(scan.id),
            Ok(false) => {}
            Err(e) => self.warn(&e),
        }
        self.live().reading = None;
        self.changed_now();
    }
}
