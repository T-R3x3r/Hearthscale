//! The file index as an agent searches it: the places the person keeps,
//! read through what the conversation may read, the text of a file the
//! index holds, and the text of a scanned page.

use std::path::Path;
use std::sync::Arc;

use async_trait::async_trait;
use contract::index::{IndexPlace, IndexSearch};
use tokio_util::sync::CancellationToken;

/// Whether the searcher may read a path now.
pub type Reads = Arc<dyn Fn(&Path) -> bool + Send + Sync>;

/// One search of an agent.
#[derive(Debug, Clone, PartialEq)]
pub struct Search {
    /// Searched together, their hits fused by rank.
    pub queries: Vec<String>,
    /// Each query is a phrase a passage holds word for word.
    pub phrase: bool,
    /// The place the search reads in; every place when none.
    pub place: Option<String>,
    pub limit: usize,
}

/// One page of a file as the index read it.
#[derive(Debug, Clone, PartialEq)]
pub struct Page {
    pub page: Option<u32>,
    /// What a person calls the page, such as `Slide 4`.
    pub label: Option<String>,
    pub text: String,
}

#[async_trait]
pub trait FileIndex: Send + Sync {
    fn places(&self) -> Vec<IndexPlace>;
    /// The files that wait to be read in the folders `reads` allows, of
    /// the place named, or of every place.
    fn waiting(&self, place: Option<&str>, reads: Reads) -> Result<u64, String>;
    /// The hits of a search for an app: the files `reads` allows, and the
    /// documents the app put when no place is named.
    async fn search(
        &self,
        app: &str,
        search: Search,
        reads: Reads,
        cancel: &CancellationToken,
    ) -> Result<IndexSearch, String>;
    /// The pages of the file a hit lies in, in order, while their text has
    /// at most `most` characters; none for a longer file or a hit that is
    /// no file's.
    fn pages(&self, hit: &str, most: usize) -> Result<Option<Vec<Page>>, String>;
    /// The text of a PDF's page that holds no text of its own, such as a
    /// scan, counting from 1: the text the index holds for that page of a
    /// file with the same bytes, else the text the device's vision model
    /// copies out of the page's picture now. An error says why there is
    /// none.
    async fn page_text(
        &self,
        pdf: &[u8],
        page: u32,
        cancel: &CancellationToken,
    ) -> Result<String, String>;
}
