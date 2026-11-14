//! A search: for each of its queries, the 50 passages whose words answer
//! best (the headers weigh three times the text) and the files whose names
//! hold the query's letters, and the 50 passages nearest the query's
//! meaning, each list filtered by what the asker may read now; then every
//! list of every query fused by reciprocal rank, a list of meanings
//! weighing three times a list of words, with at most three passages of
//! one file. Where the device's rerank model runs, it orders the best 5
//! passages of each list of words, the best 25 of each list of meanings
//! and the files among the best 30 of the fused order that answer by their
//! names alone, each by the query it answers best, and its order, fused
//! with the meanings' order, leads the answer. A file that answers by its
//! name and by a passage adds its name's share to that passage. A phrase
//! search reads only the passages that hold a query's words in a row. A
//! leg that cannot run, or whose model does not answer within the time a
//! search waits, is named in the answer with the reason, and the search
//! answers with the legs that ran.

use std::collections::HashMap;
use std::future::Future;
use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use contract::backend::IndexHit;
use contract::index::{IndexLeg, IndexLegs, IndexSearch, IndexUnavailable};
use contract::schema::JsNumber;
use ports::CancellationToken;
use ports::index::Page;
use ports::index::Reads;
use tokio::time::Instant;
use unicode_normalization::UnicodeNormalization;
use unicode_normalization::char::is_combining_mark;

use crate::Index;
use crate::files::{Spot, join};
use crate::matrix::{Key, Row};
use crate::puts::owner_of;
use crate::rules::comparable;

/// The candidates each list takes before the lists are fused.
const CANDIDATES: usize = 50;
/// The best passages of each list of words the rerank model orders.
const RERANKED_WORDS: usize = 5;
/// The best passages of each list of meanings the rerank model orders.
const RERANKED_MEANINGS: usize = 25;
/// The passages of one file or document a search answers at most.
const PER_DOCUMENT: usize = 3;
/// The constant of the reciprocal-rank fusion of the lists.
const FUSION: f64 = 5.0;
/// The weight of a list of meanings in the fusion, a list of words and
/// the names weighing one.
const MEANINGS: f64 = 3.0;
/// The constant of the reciprocal-rank fusion of the rerank model's order
/// with the meanings' order.
const RERANK_FUSION: f64 = 10.0;
/// The words of a query the words leg reads at most.
const TERMS: usize = 32;
/// A word in more than one passage of this many is common.
const COMMON: u64 = 20;
/// A word in fewer passages than this is never common.
const COMMON_LEAST: u64 = 1000;
/// How long a search waits for the models on the Server, their loads
/// included.
const MODEL_WAIT: Duration = Duration::from_secs(8);

/// Who searches: an app, whose documents the search reads beside the
/// files, and what the asker may read now. The person reads every place.
#[derive(Clone)]
pub struct Asker {
    pub app: Option<String>,
    pub reads: Option<Reads>,
}

impl Asker {
    pub fn person() -> Asker {
        Asker {
            app: None,
            reads: None,
        }
    }
}

/// What a search asks: its queries, searched together; at most `limit`
/// hits; the legs it runs; and whether each query is a phrase, which only
/// the words leg reads.
pub struct Query {
    pub queries: Vec<String>,
    pub limit: usize,
    pub legs: IndexLegs,
    pub phrase: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
enum Found {
    Passage(i64),
    Name(i64),
    Chunk(i64),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
enum Doc {
    File(i64),
    Put(i64),
}

/// What the asker may read, asked once for each folder and file.
struct Readable<'a> {
    index: &'a Index,
    asker: &'a Asker,
    folders: HashMap<i64, bool>,
    files: HashMap<i64, bool>,
}

impl Readable<'_> {
    /// Whether the asker may read a file, by its folder or by its own
    /// path.
    fn file(&mut self, spot: &Spot) -> bool {
        let Some(reads) = &self.asker.reads else {
            return true;
        };
        *self
            .folders
            .entry(spot.folder)
            .or_insert_with(|| reads(Path::new(&spot.path)))
            || *self
                .files
                .entry(spot.file)
                .or_insert_with(|| reads(Path::new(&join(&spot.path, &spot.name))))
    }

    /// Whether the asker was found before to read neither the folder nor
    /// the file.
    fn refused(&self, file: i64, folder: i64) -> bool {
        self.folders.get(&folder) == Some(&false) && self.files.get(&file) == Some(&false)
    }

    /// Whether the asker may read a row of the matrix as the stores hold
    /// it now: a passage that still lies in the file and folder the row
    /// names, of a read file the asker may read, or a passage of the
    /// asker's own documents that is still theirs. A row whose passage went
    /// or moved is noted as stale.
    fn row(&mut self, row: &Row, owner: Option<i64>, stale: &mut Vec<Row>) -> bool {
        let now = match row.key {
            Key::Passage(id) => {
                if self.refused(row.doc, row.owner) {
                    return false;
                }
                match self.index.files.lies_in(id) {
                    Ok(Some((spot, read))) if (spot.file, spot.folder) == (row.doc, row.owner) => {
                        return read && self.file(&spot);
                    }
                    held => held.map(|_| false),
                }
            }
            Key::Chunk(id) => {
                if Some(row.owner) != owner {
                    return false;
                }
                self.index
                    .puts
                    .app_of(id)
                    .map(|app| app.is_some() && app == self.asker.app)
            }
        };
        match now {
            Ok(true) => true,
            Ok(false) => {
                stale.push(*row);
                false
            }
            Err(e) => {
                self.index.warn(&e);
                false
            }
        }
    }
}

/// The words of a query, in the form the index keeps words in: lower
/// case and without diacritics; for the names, words of three letters and
/// more.
fn words_of(query: &str, least: usize) -> Vec<String> {
    query
        .split(|c: char| !c.is_alphanumeric())
        .filter(|word| word.chars().count() >= least.max(1))
        .take(TERMS)
        .map(|word| {
            word.to_lowercase()
                .nfd()
                .filter(|c| !is_combining_mark(*c))
                .collect()
        })
        .collect()
}

/// Words as an FTS5 query: each word quoted, any one of them.
fn fts_of(words: &[String]) -> Option<String> {
    (!words.is_empty()).then(|| {
        words
            .iter()
            .map(|word| format!("\"{word}\""))
            .collect::<Vec<_>>()
            .join(" OR ")
    })
}

/// Words as an FTS5 query of the text alone: all of them, in a row.
fn phrase_of(words: &[String]) -> Option<String> {
    (!words.is_empty()).then(|| format!("text : \"{}\"", words.join(" ")))
}

/// Names a leg that could not run, once.
fn missing(unavailable: &mut Vec<IndexUnavailable>, leg: IndexLeg, reason: String) {
    if !unavailable.iter().any(|held| held.leg == leg) {
        unavailable.push(IndexUnavailable { leg, reason });
    }
}

/// What a call to a model on the Server answers by the search's
/// deadline. Past it the search goes on without the answer while the call
/// runs on in its own task, so the model it loads serves the next search.
async fn in_time<T: Send + 'static>(
    until: Instant,
    model: &str,
    call: impl Future<Output = Result<T, String>> + Send + 'static,
) -> Result<T, String> {
    match tokio::time::timeout_at(until, tokio::spawn(call)).await {
        Ok(Ok(answer)) => answer,
        Ok(Err(e)) => Err(e.to_string()),
        Err(_) => Err(format!(
            "The {model} did not answer within the {} seconds a search waits.",
            MODEL_WAIT.as_secs()
        )),
    }
}

/// A size as a person reads it.
fn size_words(bytes: u64) -> String {
    const UNITS: [&str; 4] = ["KB", "MB", "GB", "TB"];
    if bytes < 1000 {
        return format!("{bytes} bytes");
    }
    let mut value = bytes as f64 / 1000.0;
    let mut unit = 0;
    while value >= 1000.0 && unit + 1 < UNITS.len() {
        value /= 1000.0;
        unit += 1;
    }
    format!("{value:.1} {}", UNITS[unit])
}

/// The lists fused by reciprocal rank, best first: each list of meanings
/// weighs `MEANINGS`, each of words one. A file that answers by its name
/// in a query's list of names adds its name's share to its best passage,
/// or stands as a hit of its own.
fn fused(
    lists: &[(IndexLeg, Vec<(Found, Doc)>)],
    names: &[Vec<(Found, Doc)>],
) -> Vec<(Found, Doc, f64)> {
    let mut fused: HashMap<Found, (f64, Doc)> = HashMap::new();
    for (leg, list) in lists {
        let weight = if *leg == IndexLeg::Vectors {
            MEANINGS
        } else {
            1.0
        };
        for (rank, (found, doc)) in list.iter().enumerate() {
            fused.entry(*found).or_insert((0.0, *doc)).0 += weight / (FUSION + rank as f64 + 1.0);
        }
    }
    for (rank, (found, doc)) in names.iter().flat_map(|list| list.iter().enumerate()) {
        let share = 1.0 / (FUSION + rank as f64 + 1.0);
        let best_passage = fused
            .iter_mut()
            .filter(|(found, (_, held))| matches!(found, Found::Passage(_)) && held == doc)
            .max_by(|a, b| a.1.0.total_cmp(&b.1.0));
        match best_passage {
            Some((_, (score, _))) => *score += share,
            None => fused.entry(*found).or_insert((0.0, *doc)).0 += share,
        }
    }
    let mut order: Vec<(Found, Doc, f64)> = fused
        .into_iter()
        .map(|(found, (score, doc))| (found, doc, score))
        .collect();
    order.sort_by(|a, b| b.2.total_cmp(&a.2));
    order
}

/// An order with at most `PER_DOCUMENT` passages of one file or document.
fn capped(mut order: Vec<(Found, Doc, f64)>) -> Vec<(Found, Doc, f64)> {
    let mut per: HashMap<Doc, usize> = HashMap::new();
    order.retain(|(_, doc, _)| {
        let count = per.entry(*doc).or_default();
        *count += 1;
        *count <= PER_DOCUMENT
    });
    order
}

impl Index {
    /// The passages that best answer a query for an app, best first,
    /// with every leg that can run: the app's own documents and the files
    /// of every place it may read now.
    pub async fn search_for(
        &self,
        app: &str,
        query: &str,
        limit: usize,
        cancel: &CancellationToken,
    ) -> Vec<IndexHit> {
        let asker = self.asker_for(app);
        let query = Query {
            queries: vec![query.to_string()],
            limit,
            legs: IndexLegs::default(),
            phrase: false,
        };
        self.search(&asker, &query, cancel).await.hits
    }

    /// An app as it searches from its backend or its views: its own
    /// documents, and the files it may read now.
    pub fn asker_for(&self, app: &str) -> Asker {
        let reach = self.reach.clone();
        let owner = app.to_string();
        Asker {
            app: Some(app.to_string()),
            reads: Some(Arc::new(move |path: &Path| reach(&owner, path))),
        }
    }

    /// The files that wait to be read in the folders the asker may read.
    pub fn waiting_for(&self, asker: &Asker) -> Result<u64, String> {
        Ok(self
            .files
            .waiting_by_folder()?
            .into_iter()
            .filter(|(path, _)| {
                asker
                    .reads
                    .as_ref()
                    .is_none_or(|reads| reads(Path::new(path)))
            })
            .map(|(_, count)| count)
            .sum())
    }

    /// The asker narrowed to one place: the files below its roots, and
    /// none of the documents apps put.
    pub fn in_place(&self, asker: Asker, place: &str) -> Result<Asker, String> {
        let held = self
            .places
            .get(place)
            .ok_or_else(|| format!("no place \"{place}\" is in the index"))?;
        let roots: Vec<String> = self
            .roots(&held)
            .iter()
            .map(|root| comparable(root))
            .collect();
        let reads = asker.reads;
        Ok(Asker {
            app: None,
            reads: Some(Arc::new(move |path: &Path| {
                let at = comparable(path);
                roots.iter().any(|root| at.starts_with(root))
                    && reads.as_ref().is_none_or(|reads| reads(path))
            })),
        })
    }

    /// The passages and files that best answer the queries, best first,
    /// at most `limit`, with each leg that was asked for and could not run.
    pub async fn search(
        &self,
        asker: &Asker,
        query: &Query,
        cancel: &CancellationToken,
    ) -> IndexSearch {
        let queries: Vec<String> = query
            .queries
            .iter()
            .map(|asked| asked.trim().to_string())
            .filter(|asked| !asked.is_empty())
            .collect();
        let until = Instant::now() + MODEL_WAIT;
        let mut unavailable = Vec::new();
        if queries.is_empty() {
            return IndexSearch {
                hits: Vec::new(),
                unavailable,
            };
        }
        let legs = IndexLegs {
            vectors: query.legs.vectors && !query.phrase,
            rerank: query.legs.rerank && !query.phrase,
            ..query.legs
        };
        let mut lists: Vec<(IndexLeg, Vec<(Found, Doc)>)> = Vec::new();
        let mut names: Vec<Vec<(Found, Doc)>> = Vec::new();
        if legs.words {
            for asked in &queries {
                match self.by_words(asker, asked, query.phrase) {
                    Ok((words, by_name, put)) => {
                        lists.push((IndexLeg::Words, words));
                        lists.push((IndexLeg::Words, put));
                        names.push(by_name);
                    }
                    Err(reason) => missing(&mut unavailable, IndexLeg::Words, reason),
                }
            }
        }
        if legs.vectors {
            match self.by_meaning(asker, &queries, until, cancel).await {
                Ok(near) => lists.extend(near.into_iter().map(|list| (IndexLeg::Vectors, list))),
                Err(reason) => missing(&mut unavailable, IndexLeg::Vectors, reason),
            }
        }
        let mut order = fused(&lists, &names);
        if legs.rerank && !order.is_empty() {
            match self.reranked(&queries, &lists, &order, until, cancel).await {
                Ok(first) => {
                    order.retain(|(found, _, _)| !first.iter().any(|held| held.0 == *found));
                    order.splice(0..0, first);
                }
                Err(reason) => missing(&mut unavailable, IndexLeg::Rerank, reason),
            }
        }
        let hits: Vec<IndexHit> = capped(order)
            .into_iter()
            .take(query.limit)
            .filter_map(|(found, _, score)| match self.hit_of(found, score) {
                Ok(hit) => hit,
                Err(e) => {
                    self.warn(&e);
                    None
                }
            })
            .collect();
        IndexSearch { hits, unavailable }
    }

    /// The best passages of each list, `RERANKED_WORDS` of each list of
    /// words and `RERANKED_MEANINGS` of each list of meanings, and the
    /// files that answer by their names alone among as many of the best of
    /// the fused order, best first by the reciprocal-rank fusion of the
    /// rerank model's order, each by its best score over the queries, with
    /// the meanings' order, each with its fused score.
    async fn reranked(
        &self,
        queries: &[String],
        lists: &[(IndexLeg, Vec<(Found, Doc)>)],
        order: &[(Found, Doc, f64)],
        until: Instant,
        cancel: &CancellationToken,
    ) -> Result<Vec<(Found, Doc, f64)>, String> {
        let mut pool: Vec<(Found, Doc)> = Vec::new();
        for (leg, list) in lists {
            let most = if *leg == IndexLeg::Vectors {
                RERANKED_MEANINGS
            } else {
                RERANKED_WORDS
            };
            for held in list.iter().take(most) {
                if !pool.contains(held) {
                    pool.push(*held);
                }
            }
        }
        pool.extend(
            order
                .iter()
                .take(RERANKED_WORDS + RERANKED_MEANINGS)
                .filter(|(found, _, _)| matches!(found, Found::Name(_)))
                .map(|(found, doc, _)| (*found, *doc)),
        );
        let mut read: Vec<((Found, Doc), String)> = Vec::new();
        for (found, doc) in pool {
            match self.hit_of(found, 0.0) {
                Ok(Some(hit)) => read.push(((found, doc), hit.text)),
                Ok(None) => {}
                Err(e) => self.warn(&e),
            }
        }
        if read.is_empty() {
            return Ok(Vec::new());
        }
        let texts: Vec<String> = read.iter().map(|(_, text)| text.clone()).collect();
        let models = self.models.clone();
        let (asked, asking) = (queries.to_vec(), cancel.clone());
        let ranked = in_time(until, "rerank model", async move {
            let mut best: Vec<Option<f64>> = vec![None; texts.len()];
            for query in &asked {
                // Past the deadline nobody reads the order: the call only
                // finishes the request under way, which loads the model.
                if Instant::now() >= until {
                    break;
                }
                let ranked = models
                    .rerank_passages(query, &texts, &asking)
                    .await?
                    .ok_or(
                        "No rerank model is ready on a Server that runs models on a graphics card.",
                    )?;
                for (at, score) in ranked {
                    if let Some(held) = best.get_mut(at) {
                        *held = Some(held.map_or(score, |held| held.max(score)));
                    }
                }
            }
            let mut order: Vec<(usize, f64)> = best
                .into_iter()
                .enumerate()
                .filter_map(|(at, score)| score.map(|score| (at, score)))
                .collect();
            order.sort_by(|a, b| b.1.total_cmp(&a.1));
            Ok::<_, String>(order)
        })
        .await?;
        let mut near: HashMap<Found, usize> = HashMap::new();
        for (_, list) in lists.iter().filter(|(leg, _)| *leg == IndexLeg::Vectors) {
            for (rank, (found, _)) in list.iter().enumerate() {
                let held = near.entry(*found).or_insert(rank);
                *held = (*held).min(rank);
            }
        }
        let mut first: Vec<(Found, Doc, f64)> = ranked
            .into_iter()
            .enumerate()
            .map(|(rank, (at, _))| {
                let ((found, doc), _) = read[at];
                let meaning = near.get(&found).copied().unwrap_or(CANDIDATES);
                let score = 1.0 / (RERANK_FUSION + rank as f64 + 1.0)
                    + 1.0 / (RERANK_FUSION + meaning as f64 + 1.0);
                (found, doc, score)
            })
            .collect();
        first.sort_by(|a, b| b.2.total_cmp(&a.2));
        Ok(first)
    }

    /// The pages of the file a hit lies in, in order, while their text has
    /// at most `most` characters; none for a longer file or a hit that is
    /// no file's.
    pub fn pages(&self, hit: &str, most: usize) -> Result<Option<Vec<Page>>, String> {
        let file = match hit.split_at_checked(1) {
            Some(("p", id)) => match id.parse() {
                Ok(id) => self.files.file_of(id)?,
                Err(_) => None,
            },
            Some(("f", id)) => id.parse().ok(),
            _ => None,
        };
        let Some(passages) = file
            .map(|file| self.files.file_pages(file, most))
            .transpose()?
            .flatten()
        else {
            return Ok(None);
        };
        let mut pages: Vec<Page> = Vec::new();
        for (page, label, text) in passages {
            match pages.last_mut() {
                Some(held) if held.page == page => {
                    held.text.push_str("\n\n");
                    held.text.push_str(&text);
                }
                _ => pages.push(Page { page, label, text }),
            }
        }
        Ok(Some(pages))
    }

    /// The words of a query that the words leg reads: in a large index a
    /// word in more than one passage of twenty adds almost nothing to a
    /// passage's rank and most of the cost of the search, so it is left
    /// out; when every word is that common, the two rarest stay.
    fn rarer(&self, words: Vec<String>) -> Result<Vec<String>, String> {
        let total = self.files.passage_count()?;
        let common = (total / COMMON).max(COMMON_LEAST);
        let counts = self.files.passages_with(&words)?;
        let mut counted: Vec<(String, u64)> = words.into_iter().zip(counts).collect();
        if counted.iter().any(|(_, count)| *count <= common) {
            counted.retain(|(_, count)| *count <= common);
        } else {
            counted.sort_by_key(|(_, count)| *count);
            counted.truncate(2);
        }
        Ok(counted.into_iter().map(|(word, _)| word).collect())
    }

    /// The words leg of one query: the files' passages, the files' names
    /// and the asker's own passages, each filtered; for a phrase, the
    /// passages that hold it.
    #[allow(clippy::type_complexity)]
    fn by_words(
        &self,
        asker: &Asker,
        query: &str,
        phrase: bool,
    ) -> Result<(Vec<(Found, Doc)>, Vec<(Found, Doc)>, Vec<(Found, Doc)>), String> {
        let mut reads = Readable {
            index: self,
            asker,
            folders: HashMap::new(),
            files: HashMap::new(),
        };
        let asked = words_of(query, 1);
        let (passages, own) = if phrase {
            (phrase_of(&asked), phrase_of(&asked))
        } else {
            (fts_of(&self.rarer(asked.clone())?), fts_of(&asked))
        };
        let mut words = Vec::new();
        if let Some(fts) = passages {
            self.files.by_words(&fts, |passage, spot| {
                if reads.file(&spot) {
                    words.push((Found::Passage(passage), Doc::File(spot.file)));
                }
                words.len() < CANDIDATES
            })?;
        }
        let mut names = Vec::new();
        if !phrase && let Some(fts) = fts_of(&words_of(query, 3)) {
            self.files.by_names(&fts, |spot| {
                if reads.file(&spot) {
                    names.push((Found::Name(spot.file), Doc::File(spot.file)));
                }
                names.len() < CANDIDATES
            })?;
        }
        let mut put = Vec::new();
        if let (Some(app), Some(fts)) = (&asker.app, own) {
            put = self
                .puts
                .by_words(app, &fts, CANDIDATES)?
                .into_iter()
                .map(|(chunk, document)| (Found::Chunk(chunk), Doc::Put(document)))
                .collect();
        }
        Ok((words, names, put))
    }

    /// The meanings leg: for each query, the passages nearest it by the
    /// active model, filtered; the queries are embedded in one batch.
    async fn by_meaning(
        &self,
        asker: &Asker,
        queries: &[String],
        until: Instant,
        cancel: &CancellationToken,
    ) -> Result<Vec<Vec<(Found, Doc)>>, String> {
        let model = {
            let matrix = self.matrix.read().unwrap_or_else(|e| e.into_inner());
            match matrix.as_ref() {
                Some(matrix) if matrix.len() > 0 => matrix.model.clone(),
                _ => {
                    return Err(match self.live().unavailable.clone() {
                        Some(reason) => reason,
                        None => "No passage has its meaning yet.".into(),
                    });
                }
            }
        };
        let models = self.models.clone();
        let (identity, asked, asking) = (model.clone(), queries.to_vec(), cancel.clone());
        let vectors = in_time(until, "embedding model", async move {
            models.embed_queries(&identity, &asked, &asking).await
        })
        .await?;
        if vectors.len() != queries.len() {
            return Err("the embedding model answered no vector".into());
        }
        let index = self.me.upgrade().ok_or("the index closed")?;
        let asker = asker.clone();
        tokio::task::spawn_blocking(move || {
            let owner = asker.app.as_deref().map(owner_of);
            let mut reads = Readable {
                index: &index,
                asker: &asker,
                folders: HashMap::new(),
                files: HashMap::new(),
            };
            let mut stale: Vec<Row> = Vec::new();
            let guard = index.matrix.read().unwrap_or_else(|e| e.into_inner());
            let Some(matrix) = guard.as_ref().filter(|matrix| matrix.model == model) else {
                return Err("The embedding model changed during the search.".to_string());
            };
            let mut lists = Vec::with_capacity(vectors.len());
            for vector in &vectors {
                let near = matrix.nearest(
                    vector,
                    CANDIDATES,
                    |row: &Row| reads.row(row, owner, &mut stale),
                    |keys| {
                        let passages: Vec<i64> = keys
                            .iter()
                            .filter_map(|key| matches!(key, Key::Passage(_)).then_some(key.id()))
                            .collect();
                        let chunks: Vec<i64> = keys
                            .iter()
                            .filter_map(|key| matches!(key, Key::Chunk(_)).then_some(key.id()))
                            .collect();
                        let mut out = HashMap::new();
                        for (id, vector) in index
                            .files
                            .vectors_of(&model, &passages)
                            .unwrap_or_default()
                        {
                            out.insert(Key::Passage(id), vector);
                        }
                        for (id, vector) in
                            index.puts.vectors_of(&model, &chunks).unwrap_or_default()
                        {
                            out.insert(Key::Chunk(id), vector);
                        }
                        out
                    },
                )?;
                lists.push(
                    near.into_iter()
                        .map(|(row, _)| match row.key {
                            Key::Passage(id) => (Found::Passage(id), Doc::File(row.doc)),
                            Key::Chunk(id) => (Found::Chunk(id), Doc::Put(row.doc)),
                        })
                        .collect(),
                );
            }
            drop(guard);
            if !stale.is_empty() {
                let mut matrix = index.matrix.write().unwrap_or_else(|e| e.into_inner());
                if let Some(matrix) = matrix.as_mut() {
                    for row in &stale {
                        matrix.remove_stale(row);
                    }
                }
            }
            Ok(lists)
        })
        .await
        .map_err(|e| e.to_string())?
    }

    fn hit_of(&self, found: Found, score: f64) -> Result<Option<IndexHit>, String> {
        Ok(match found {
            Found::Passage(id) => self.files.passage_hit(id)?.map(|hit| IndexHit {
                id: format!("p{id}"),
                source: hit.path,
                title: Some(hit.name),
                page: hit.page,
                label: hit.label,
                start: Some(hit.start),
                end: Some(hit.end),
                place: Some(hit.place),
                text: hit.text,
                score: JsNumber(score),
            }),
            Found::Name(id) => self.files.file_hit(id)?.map(|hit| {
                let day = chrono::DateTime::from_timestamp_millis(hit.modified)
                    .map(|time| time.format("%Y-%m-%d").to_string())
                    .unwrap_or_default();
                IndexHit {
                    id: format!("f{id}"),
                    text: format!(
                        "{} in {}, {}, changed on {day}",
                        hit.name,
                        hit.folder,
                        size_words(hit.size)
                    ),
                    source: hit.path,
                    title: Some(hit.name),
                    page: None,
                    label: None,
                    start: None,
                    end: None,
                    place: Some(hit.place),
                    score: JsNumber(score),
                }
            }),
            Found::Chunk(id) => self.puts.chunk_hit(id)?.map(|hit| IndexHit {
                id: format!("a{id}"),
                source: hit.source,
                title: hit.title,
                page: hit.page,
                label: None,
                start: None,
                end: None,
                place: None,
                text: hit.text,
                score: JsNumber(score),
            }),
        })
    }
}
