//! The index as the agent harness reaches it: a search through what a
//! conversation may read, the pages of a hit's file, and the text of a
//! scanned page.

use contract::index::{IndexLegs, IndexPlace, IndexSearch};
use contract::models::Priority;
use extract::Format;
use ports::CancellationToken;
use ports::index::{FileIndex, Page, Reads, Search};
use sha2::{Digest, Sha256};

use crate::scans::NO_READER;
use crate::{Asker, Index, Query};

#[ports::async_trait]
impl FileIndex for Index {
    fn places(&self) -> Vec<IndexPlace> {
        Index::places(self)
    }

    fn waiting(&self, place: Option<&str>, reads: Reads) -> Result<u64, String> {
        let asker = Asker {
            app: None,
            reads: Some(reads),
        };
        let asker = match place {
            Some(place) => self.in_place(asker, place)?,
            None => asker,
        };
        self.waiting_for(&asker)
    }

    async fn search(
        &self,
        app: &str,
        search: Search,
        reads: Reads,
        cancel: &CancellationToken,
    ) -> Result<IndexSearch, String> {
        let asker = Asker {
            app: Some(app.to_string()),
            reads: Some(reads),
        };
        let asker = match &search.place {
            Some(place) => self.in_place(asker, place)?,
            None => asker,
        };
        let query = Query {
            queries: search.queries,
            limit: search.limit,
            legs: IndexLegs::default(),
            phrase: search.phrase,
        };
        Ok(Index::search(self, &asker, &query, cancel).await)
    }

    fn pages(&self, hit: &str, most: usize) -> Result<Option<Vec<Page>>, String> {
        Index::pages(self, hit, most)
    }

    async fn page_text(
        &self,
        pdf: &[u8],
        page: u32,
        cancel: &CancellationToken,
    ) -> Result<String, String> {
        let held = self.files.page_text(&Sha256::digest(pdf), page)?;
        if !extract::is_blank(&held) {
            return Ok(held);
        }
        if self.models.page_reader().is_none() {
            return Err(NO_READER.into());
        }
        self.read_picture(Format::Pdf, pdf, page, Priority::Interactive, cancel)
            .await
    }
}
