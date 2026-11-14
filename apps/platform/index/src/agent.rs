//! The index as the agent harness reaches it: a search through what a
//! conversation may read, and the pages of a hit's file.

use contract::index::{IndexLegs, IndexPlace, IndexSearch};
use ports::CancellationToken;
use ports::index::{FileIndex, Page, Reads, Search};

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
}
