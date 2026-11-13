//! A search: for each of its queries, the 50 passages whose words answer
//! best (the headers weigh three times the text) and the files whose names
//! hold the query's letters, and the 50 passages nearest the query's
//! meaning, each list filtered by what the asker may read now; then every
//! list of every query fused by reciprocal rank with at most three
//! passages of one file. The device's rerank model orders the best 20
//! where it runs, each by the query it answers best. A file that answers
//! by its name and by a passage adds its name's share to that passage. A
//! phrase search reads only the passages that hold a query's words in a
//! row. A leg that cannot run is named in the answer with the reason, and
//! the search answers with the legs that ran.

use std::collections::HashMap;
use std::path::Path;
use std::sync::Arc;

use contract::backend::IndexHit;
use contract::index::{IndexLeg, IndexLegs, IndexSearch, IndexUnavailable};
use contract::schema::JsNumber;
use ports::CancellationToken;
use ports::index::Page;
pub use ports::index::Reads;
use unicode_normalization::UnicodeNormalization;
use unicode_normalization::char::is_combining_mark;

use crate::Index;
use crate::matrix::{Key, Row};
use crate::puts::owner_of;
use crate::rules::comparable;

/// The candidates each list takes before the lists are fused.
const CANDIDATES: usize = 50;
/// The rows a filtered list of words reads to find its candidates.
const FILTERED: usize = 1000;
/// The fused candidates the rerank model orders.
const RERANKED: usize = 20;
/// The passages of one file or document a search answers at most.
const PER_DOCUMENT: usize = 3;
/// The constant of reciprocal-rank fusion.
const FUSION: f64 = 60.0;
/// The words of a query the words leg reads at most.
const TERMS: usize = 32;
/// A word in more than one passage of this many is common.
const COMMON: u64 = 20;
/// A word in fewer passages than this is never common.
const COMMON_LEAST: u64 = 1000;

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
    fn file(&mut self, file: i64, folder: i64) -> bool {
        let Some(reads) = &self.asker.reads else {
            return true;
        };
        let index = self.index;
        let in_folder = *self.folders.entry(folder).or_insert_with(|| {
            index
                .files
                .folder_path(folder)
                .ok()
                .flatten()
                .is_some_and(|path| reads(Path::new(&path)))
        });
        in_folder
            || *self.files.entry(file).or_insert_with(|| {
                index
                    .files
                    .file_hit(file)
                    .ok()
                    .flatten()
                    .is_some_and(|hit| reads(Path::new(&hit.path)))
            })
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
        let mut lists: Vec<Vec<(Found, Doc)>> = Vec::new();
        let mut names: Vec<Vec<(Found, Doc)>> = Vec::new();
        if legs.words {
            for asked in &queries {
                match self.by_words(asker, asked, query.phrase) {
                    Ok((words, by_name, put)) => {
                        lists.push(words);
                        lists.push(put);
                        names.push(by_name);
                    }
                    Err(reason) => missing(&mut unavailable, IndexLeg::Words, reason),
                }
            }
        }
        if legs.vectors {
            match self.by_meaning(asker, &queries, cancel).await {
                Ok(near) => lists.extend(near),
                Err(reason) => missing(&mut unavailable, IndexLeg::Vectors, reason),
            }
        }
        let mut fused: HashMap<Found, (f64, Doc)> = HashMap::new();
        for list in &lists {
            for (rank, (found, doc)) in list.iter().enumerate() {
                fused.entry(*found).or_insert((0.0, *doc)).0 += 1.0 / (FUSION + rank as f64 + 1.0);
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
        let mut per: HashMap<Doc, usize> = HashMap::new();
        order.retain(|(_, doc, _)| {
            let count = per.entry(*doc).or_default();
            *count += 1;
            *count <= PER_DOCUMENT
        });
        let mut hits: Vec<IndexHit> = order
            .into_iter()
            .take(RERANKED.max(query.limit))
            .filter_map(|(found, _, score)| match self.hit_of(found, score) {
                Ok(hit) => hit,
                Err(e) => {
                    self.warn(&e);
                    None
                }
            })
            .collect();
        if legs.rerank && !hits.is_empty() {
            let top = hits.len().min(RERANKED);
            let texts: Vec<String> = hits[..top].iter().map(|hit| hit.text.clone()).collect();
            match self.reranked(&queries, &texts, cancel).await {
                Ok(ranked) => {
                    let mut reordered: Vec<IndexHit> = ranked
                        .into_iter()
                        .map(|(at, score)| {
                            let mut hit = hits[at].clone();
                            hit.score = JsNumber(score);
                            hit
                        })
                        .collect();
                    reordered.extend(hits.drain(top..));
                    hits = reordered;
                }
                Err(reason) => missing(&mut unavailable, IndexLeg::Rerank, reason),
            }
        }
        hits.truncate(query.limit);
        IndexSearch { hits, unavailable }
    }

    /// The passages in the rerank model's order, each by its best score
    /// over the queries.
    async fn reranked(
        &self,
        queries: &[String],
        texts: &[String],
        cancel: &CancellationToken,
    ) -> Result<Vec<(usize, f64)>, String> {
        let mut best: Vec<Option<f64>> = vec![None; texts.len()];
        for query in queries {
            let ranked = self
                .models
                .rerank_passages(query, texts, cancel)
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
        Ok(order)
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
        let read = if asker.reads.is_some() {
            FILTERED
        } else {
            CANDIDATES
        };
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
            for (passage, file, folder) in self.files.by_words(&fts, read)? {
                if words.len() == CANDIDATES {
                    break;
                }
                if reads.file(file, folder) {
                    words.push((Found::Passage(passage), Doc::File(file)));
                }
            }
        }
        let mut names = Vec::new();
        if !phrase && let Some(fts) = fts_of(&words_of(query, 3)) {
            for (file, folder) in self.files.by_names(&fts, read)? {
                if names.len() == CANDIDATES {
                    break;
                }
                if reads.file(file, folder) {
                    names.push((Found::Name(file), Doc::File(file)));
                }
            }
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
        let vectors = self.models.embed_queries(&model, queries, cancel).await?;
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
            let matrix = index.matrix.read().unwrap_or_else(|e| e.into_inner());
            let Some(matrix) = matrix.as_ref().filter(|matrix| matrix.model == model) else {
                return Err("The embedding model changed during the search.".to_string());
            };
            let mut lists = Vec::with_capacity(vectors.len());
            for vector in &vectors {
                let near = matrix.nearest(
                    vector,
                    CANDIDATES,
                    |row: &Row| match row.key {
                        Key::Passage(_) => reads.file(row.doc, row.owner),
                        Key::Chunk(_) => Some(row.owner) == owner,
                    },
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
