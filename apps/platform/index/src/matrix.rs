//! The meanings in memory: one row for each passage whose vector the
//! active embedding model made, scanned whole for each search by up to
//! eight threads, outside the databases' locks. A vector is kept as one byte for each dimension and
//! a scale, in the form `vector_bytes` writes, which the stores keep too.
//! On a device with little memory the rows hold one bit for each
//! dimension; the best 400 by those bits are scored again from the stores.

use std::cmp::{Ordering, Reverse};
use std::collections::{BinaryHeap, HashMap};

/// The rows the bit form scores again.
const RESCORED: usize = 400;

/// What a row stands for: a passage of a file in `files.db`, or a passage
/// of a document an app put, in `search.db`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub(crate) enum Key {
    Passage(i64),
    Chunk(i64),
}

impl Key {
    pub(crate) fn id(self) -> i64 {
        match self {
            Key::Passage(id) | Key::Chunk(id) => id,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct Row {
    pub key: Key,
    /// The folder of a file, or the app that put a document.
    pub owner: i64,
    /// The file, or the document an app put.
    pub doc: i64,
}

pub(crate) struct Matrix {
    pub model: String,
    dims: usize,
    bits_only: bool,
    codes: Vec<i8>,
    bits: Vec<u64>,
    scales: Vec<f32>,
    rows: Vec<Row>,
    at: HashMap<Key, usize>,
}

/// A vector as the stores and the matrix keep it: its scale as four
/// little-endian bytes, then one signed byte for each dimension. The
/// vector is scaled to length 1 first.
pub(crate) fn vector_bytes(vector: &[f32]) -> Vec<u8> {
    let length = vector.iter().map(|x| x * x).sum::<f32>().sqrt();
    let unit: Vec<f32> = vector
        .iter()
        .map(|x| if length > 0.0 { x / length } else { 0.0 })
        .collect();
    let most = unit.iter().fold(0.0f32, |most, x| most.max(x.abs()));
    let scale = if most > 0.0 { most / 127.0 } else { 1.0 };
    let mut out = Vec::with_capacity(4 + unit.len());
    out.extend_from_slice(&scale.to_le_bytes());
    out.extend(unit.iter().map(|x| (x / scale).round() as i8 as u8));
    out
}

fn parts(bytes: &[u8]) -> Option<(f32, &[u8])> {
    let (scale, codes) = bytes.split_first_chunk::<4>()?;
    Some((f32::from_le_bytes(*scale), codes))
}

/// A score with an order, the nearest last.
#[derive(Clone, Copy, PartialEq)]
struct Near(f32, usize);

impl Eq for Near {}

impl PartialOrd for Near {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

impl Ord for Near {
    fn cmp(&self, other: &Self) -> Ordering {
        self.0.total_cmp(&other.0).then(other.1.cmp(&self.1))
    }
}

/// The best `k` rows by a score, of those the filter allows; the filter
/// is asked only of a row that would enter the best.
fn best(
    count: usize,
    k: usize,
    score: impl Fn(usize) -> f32,
    mut allowed: impl FnMut(usize) -> bool,
) -> Vec<Near> {
    let mut heap: BinaryHeap<Reverse<Near>> = BinaryHeap::with_capacity(k + 1);
    for at in 0..count {
        let near = Near(score(at), at);
        if heap.len() == k && heap.peek().is_some_and(|Reverse(low)| near <= *low) {
            continue;
        }
        if !allowed(at) {
            continue;
        }
        heap.push(Reverse(near));
        if heap.len() > k {
            heap.pop();
        }
    }
    let mut out: Vec<Near> = heap.into_iter().map(|Reverse(near)| near).collect();
    out.sort_by(|a, b| b.cmp(a));
    out
}

/// The dot product of two rows of codes, in lanes the compiler keeps in
/// vector registers.
fn dot(a: &[i8], b: &[i8]) -> i32 {
    const LANES: usize = 16;
    let mut lanes = [0i32; LANES];
    let (a_whole, a_rest) = a.as_chunks::<LANES>();
    let (b_whole, b_rest) = b.as_chunks::<LANES>();
    for (a, b) in a_whole.iter().zip(b_whole) {
        for lane in 0..LANES {
            lanes[lane] += i32::from(a[lane]) * i32::from(b[lane]);
        }
    }
    let rest: i32 = a_rest
        .iter()
        .zip(b_rest)
        .map(|(a, b)| i32::from(*a) * i32::from(*b))
        .sum();
    lanes.iter().sum::<i32>() + rest
}

/// The rows one thread scores at least.
const SHARE: usize = 8192;

impl Matrix {
    /// Every row's score for the query, scored by several threads.
    fn scores(&self, query: &[i8], query_scale: f32) -> Vec<f32> {
        let mut scores = vec![0f32; self.rows.len()];
        let threads = std::thread::available_parallelism()
            .map_or(1, |n| n.get())
            .min(8);
        let share = self.rows.len().div_ceil(threads).max(SHARE);
        std::thread::scope(|scope| {
            for (part, out) in scores.chunks_mut(share).enumerate() {
                scope.spawn(move || {
                    for (i, score) in out.iter_mut().enumerate() {
                        let at = part * share + i;
                        let codes = &self.codes[at * self.dims..(at + 1) * self.dims];
                        *score = dot(codes, query) as f32 * self.scales[at] * query_scale;
                    }
                });
            }
        });
        scores
    }

    pub(crate) fn new(model: String, bits_only: bool) -> Matrix {
        Matrix {
            model,
            dims: 0,
            bits_only,
            codes: Vec::new(),
            bits: Vec::new(),
            scales: Vec::new(),
            rows: Vec::new(),
            at: HashMap::new(),
        }
    }

    pub(crate) fn len(&self) -> usize {
        self.rows.len()
    }

    fn words(&self) -> usize {
        self.dims.div_ceil(64)
    }

    /// Adds a row, in place of the row of the same key.
    pub(crate) fn add(&mut self, row: Row, bytes: &[u8]) -> Result<(), String> {
        let (scale, codes) = parts(bytes).ok_or("a vector is too short")?;
        if self.rows.is_empty() && self.dims == 0 {
            self.dims = codes.len();
        }
        if codes.len() != self.dims {
            return Err(format!(
                "a vector of {} dimensions beside vectors of {}",
                codes.len(),
                self.dims
            ));
        }
        self.remove(row.key);
        self.at.insert(row.key, self.rows.len());
        self.rows.push(row);
        self.scales.push(scale);
        if self.bits_only {
            let mut words = vec![0u64; self.words()];
            for (i, code) in codes.iter().enumerate() {
                if (*code as i8) > 0 {
                    words[i / 64] |= 1 << (i % 64);
                }
            }
            self.bits.extend(words);
        } else {
            self.codes.extend(codes.iter().map(|code| *code as i8));
        }
        Ok(())
    }

    pub(crate) fn remove(&mut self, key: Key) {
        let Some(at) = self.at.remove(&key) else {
            return;
        };
        let last = self.rows.len() - 1;
        self.rows.swap_remove(at);
        self.scales.swap_remove(at);
        if self.bits_only {
            let words = self.words();
            for word in 0..words {
                self.bits.swap(at * words + word, last * words + word);
            }
            self.bits.truncate(last * words);
        } else {
            for dim in 0..self.dims {
                self.codes
                    .swap(at * self.dims + dim, last * self.dims + dim);
            }
            self.codes.truncate(last * self.dims);
        }
        if at < last {
            self.at.insert(self.rows[at].key, at);
        }
    }

    /// Removes a row while it is the row its key has.
    pub(crate) fn remove_stale(&mut self, row: &Row) {
        if self
            .at
            .get(&row.key)
            .is_some_and(|at| self.rows[*at] == *row)
        {
            self.remove(row.key);
        }
    }

    /// The `k` rows nearest the query, nearest first, of those the filter
    /// allows, each with its score. The bit form reads the vectors of its
    /// best rows through `stored` to score them again.
    pub(crate) fn nearest(
        &self,
        query: &[f32],
        k: usize,
        mut allowed: impl FnMut(&Row) -> bool,
        stored: impl Fn(&[Key]) -> HashMap<Key, Vec<u8>>,
    ) -> Result<Vec<(Row, f32)>, String> {
        if self.rows.is_empty() {
            return Ok(Vec::new());
        }
        if query.len() != self.dims {
            return Err(format!(
                "the query has {} dimensions and the meanings {}",
                query.len(),
                self.dims
            ));
        }
        let query_bytes = vector_bytes(query);
        let (query_scale, query_codes) = parts(&query_bytes).ok_or("an empty query")?;
        let query_codes: Vec<i8> = query_codes.iter().map(|code| *code as i8).collect();
        let dot = |codes: &[i8]| -> i32 { dot(codes, &query_codes) };
        if !self.bits_only {
            let scores = self.scores(&query_codes, query_scale);
            let found = best(
                self.rows.len(),
                k,
                |at| scores[at],
                |at| allowed(&self.rows[at]),
            );
            return Ok(found
                .into_iter()
                .map(|Near(score, at)| (self.rows[at], score))
                .collect());
        }
        let words = self.words();
        let mut query_bits = vec![0u64; words];
        for (i, code) in query_codes.iter().enumerate() {
            if *code > 0 {
                query_bits[i / 64] |= 1 << (i % 64);
            }
        }
        let shortlist = best(
            self.rows.len(),
            RESCORED.max(k),
            |at| {
                let row = &self.bits[at * words..(at + 1) * words];
                let apart: u32 = row
                    .iter()
                    .zip(&query_bits)
                    .map(|(a, b)| (a ^ b).count_ones())
                    .sum();
                -(apart as f32)
            },
            |at| allowed(&self.rows[at]),
        );
        let keys: Vec<Key> = shortlist
            .iter()
            .map(|Near(_, at)| self.rows[*at].key)
            .collect();
        let vectors = stored(&keys);
        let mut scored: Vec<(Row, f32)> = shortlist
            .into_iter()
            .filter_map(|Near(_, at)| {
                let row = self.rows[at];
                let (scale, codes) = parts(vectors.get(&row.key)?)?;
                let codes: Vec<i8> = codes.iter().map(|code| *code as i8).collect();
                (codes.len() == self.dims).then(|| (row, dot(&codes) as f32 * scale * query_scale))
            })
            .collect();
        scored.sort_by(|a, b| b.1.total_cmp(&a.1));
        scored.truncate(k);
        Ok(scored)
    }
}
