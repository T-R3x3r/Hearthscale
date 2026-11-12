//! The catalogue's search: BM25 over stemmed words of each entry's name,
//! source, description and parameter names, stemmed by Porter's
//! algorithm as the `stemmer` package writes it. An exact tool name always
//! matches first; a query with no match answers nothing, and the caller
//! answers the list of sources instead.

use std::collections::{HashMap, HashSet};
use std::sync::LazyLock;

use fancy_regex::Regex;

const K1: f64 = 1.2;
const B: f64 = 0.75;

const STEP2: &[(&str, &str)] = &[
    ("ational", "ate"),
    ("tional", "tion"),
    ("enci", "ence"),
    ("anci", "ance"),
    ("izer", "ize"),
    ("bli", "ble"),
    ("alli", "al"),
    ("entli", "ent"),
    ("eli", "e"),
    ("ousli", "ous"),
    ("ization", "ize"),
    ("ation", "ate"),
    ("ator", "ate"),
    ("alism", "al"),
    ("iveness", "ive"),
    ("fulness", "ful"),
    ("ousness", "ous"),
    ("aliti", "al"),
    ("iviti", "ive"),
    ("biliti", "ble"),
    ("logi", "log"),
];

const STEP3: &[(&str, &str)] = &[
    ("icate", "ic"),
    ("ative", ""),
    ("alize", "al"),
    ("iciti", "ic"),
    ("ical", "ic"),
    ("ful", ""),
    ("ness", ""),
];

struct Rules {
    gt0: Regex,
    eq1: Regex,
    gt1: Regex,
    vowel_in_stem: Regex,
    consonant_like: Regex,
    ll: Regex,
    e: Regex,
    y: Regex,
    ion: Regex,
    ed_or_ing: Regex,
    at_bl_iz: Regex,
    eed: Regex,
    s: Regex,
    sses_or_ies: Regex,
    double: Regex,
    step2: Regex,
    step3: Regex,
    step4: Regex,
}

static RULES: LazyLock<Rules> = LazyLock::new(|| {
    let consonants = "([^aeiou][^aeiouy]*)";
    let vowels = "([aeiouy][aeiou]*)";
    let re = |pattern: &str| Regex::new(pattern).expect("a stemming rule is a regular expression");
    Rules {
        gt0: re(&format!("^{consonants}?{vowels}{consonants}")),
        eq1: re(&format!("^{consonants}?{vowels}{consonants}{vowels}?$")),
        gt1: re(&format!("^{consonants}?({vowels}{consonants}){{2,}}")),
        vowel_in_stem: re(&format!("^{consonants}?[aeiouy]")),
        consonant_like: re(&format!("^{consonants}[aeiouy][^aeiouwxy]$")),
        ll: re("ll$"),
        e: re("^(.+?)e$"),
        y: re("^(.+?)y$"),
        ion: re("^(.+?(s|t))(ion)$"),
        ed_or_ing: re("^(.+?)(ed|ing)$"),
        at_bl_iz: re("(at|bl|iz)$"),
        eed: re("^(.+?)eed$"),
        s: re("^.+?[^s]s$"),
        sses_or_ies: re("^.+?(ss|i)es$"),
        double: re(r"([^aeiouylsz])\1$"),
        step2: re(
            "^(.+?)(ational|tional|enci|anci|izer|bli|alli|entli|eli|ousli|ization|ation|ator|alism|iveness|fulness|ousness|aliti|iviti|biliti|logi)$",
        ),
        step3: re("^(.+?)(icate|ative|alize|iciti|ical|ful|ness)$"),
        step4: re(
            "^(.+?)(al|ance|ence|er|ic|able|ible|ant|ement|ment|ent|ou|ism|ate|iti|ous|ive|ize)$",
        ),
    }
});

fn test(rule: &Regex, text: &str) -> bool {
    rule.is_match(text).unwrap_or(false)
}

/// The groups of a rule's match, by index; none when it does not match.
fn groups(rule: &Regex, text: &str) -> Option<Vec<String>> {
    let captures = rule.captures(text).ok().flatten()?;
    Some(
        (0..captures.len())
            .map(|i| {
                captures
                    .get(i)
                    .map_or(String::new(), |m| m.as_str().to_string())
            })
            .collect(),
    )
}

/// The stem of a lowercase word.
fn stem(value: &str) -> String {
    let rules = &*RULES;
    let mut result = value.to_lowercase();
    if result.chars().count() < 3 {
        return result;
    }
    let first_y = result.starts_with('y');
    if first_y {
        result = format!("Y{}", &result[1..]);
    }
    // Step 1a.
    if test(&rules.sses_or_ies, &result) {
        result.truncate(result.len() - 2);
    } else if test(&rules.s, &result) {
        result.truncate(result.len() - 1);
    }
    // Step 1b.
    if let Some(m) = groups(&rules.eed, &result) {
        if test(&rules.gt0, &m[1]) {
            result.truncate(result.len() - 1);
        }
    } else if let Some(m) =
        groups(&rules.ed_or_ing, &result).filter(|m| test(&rules.vowel_in_stem, &m[1]))
    {
        result = m[1].clone();
        if test(&rules.at_bl_iz, &result) {
            result.push('e');
        } else if test(&rules.double, &result) {
            result.truncate(result.len() - 1);
        } else if test(&rules.consonant_like, &result) {
            result.push('e');
        }
    }
    // Step 1c.
    if let Some(m) = groups(&rules.y, &result).filter(|m| test(&rules.vowel_in_stem, &m[1])) {
        result = format!("{}i", m[1]);
    }
    // Step 2.
    if let Some(m) = groups(&rules.step2, &result).filter(|m| test(&rules.gt0, &m[1])) {
        let to = STEP2
            .iter()
            .find(|(from, _)| *from == m[2])
            .map_or("", |(_, to)| to);
        result = format!("{}{to}", m[1]);
    }
    // Step 3.
    if let Some(m) = groups(&rules.step3, &result).filter(|m| test(&rules.gt0, &m[1])) {
        let to = STEP3
            .iter()
            .find(|(from, _)| *from == m[2])
            .map_or("", |(_, to)| to);
        result = format!("{}{to}", m[1]);
    }
    // Step 4.
    if let Some(m) = groups(&rules.step4, &result) {
        if test(&rules.gt1, &m[1]) {
            result = m[1].clone();
        }
    } else if let Some(m) = groups(&rules.ion, &result).filter(|m| test(&rules.gt1, &m[1])) {
        result = m[1].clone();
    }
    // Step 5.
    if let Some(m) = groups(&rules.e, &result).filter(|m| {
        test(&rules.gt1, &m[1]) || (test(&rules.eq1, &m[1]) && !test(&rules.consonant_like, &m[1]))
    }) {
        result = m[1].clone();
    }
    if test(&rules.ll, &result) && test(&rules.gt1, &result) {
        result.truncate(result.len() - 1);
    }
    if first_y {
        result = format!("y{}", &result[1..]);
    }
    result
}

/// One searchable row: what the index scores it by.
pub struct SearchRow {
    pub name: String,
    pub source: String,
    pub description: String,
    pub parameters: Vec<String>,
}

fn words(text: &str) -> Vec<String> {
    text.to_lowercase()
        .split(|c: char| !(c.is_ascii_lowercase() || c.is_ascii_digit()))
        .filter(|w| w.len() > 1)
        .map(stem)
        .collect()
}

/// The terms of a row: the name split at its separators counts twice, so
/// a query naming a tool finds it ahead of one that mentions it.
fn terms(row: &SearchRow) -> Vec<String> {
    let name = words(&row.name.replace(['_', '.', '-'], " "));
    let mut out = name.clone();
    out.extend(name);
    out.extend(words(&row.source));
    out.extend(words(&row.description));
    out.extend(row.parameters.iter().flat_map(|p| words(p)));
    out
}

/// The rows in rank order for one query, by their index; only rows that
/// share a term with the query are answered.
pub fn rank(rows: &[SearchRow], query: &str, limit: usize) -> Vec<usize> {
    let query_name = toolkit::js::trim(query);
    let exact: Vec<usize> = (0..rows.len())
        .filter(|&i| rows[i].name == query_name)
        .collect();
    let documents: Vec<Vec<String>> = rows.iter().map(terms).collect();
    let frequency = frequency_of(&documents);
    let scored = scored(&documents, &frequency, &words(query));
    let mut out: Vec<usize> = Vec::new();
    for i in exact.into_iter().chain(scored) {
        if out.contains(&i) {
            continue;
        }
        out.push(i);
        if out.len() >= limit {
            break;
        }
    }
    out
}

/// The rows in rank order for a person's message, by their index: only
/// its terms that at most half of the rows hold count, so the words that
/// most rows share match none.
pub fn rank_message(rows: &[SearchRow], message: &str, limit: usize) -> Vec<usize> {
    let documents: Vec<Vec<String>> = rows.iter().map(terms).collect();
    let frequency = frequency_of(&documents);
    let distinct: Vec<String> = words(message)
        .into_iter()
        .filter(|term| {
            frequency
                .get(term.as_str())
                .is_some_and(|df| df * 2 <= rows.len())
        })
        .collect();
    let mut out = scored(&documents, &frequency, &distinct);
    out.truncate(limit);
    out
}

/// How many documents hold each term.
fn frequency_of(documents: &[Vec<String>]) -> HashMap<&str, usize> {
    let mut frequency: HashMap<&str, usize> = HashMap::new();
    for document in documents {
        for term in document.iter().map(String::as_str).collect::<HashSet<_>>() {
            *frequency.entry(term).or_default() += 1;
        }
    }
    frequency
}

/// The documents that share a term with `query_terms`, best first, by
/// BM25.
fn scored(
    documents: &[Vec<String>],
    frequency: &HashMap<&str, usize>,
    query_terms: &[String],
) -> Vec<usize> {
    let average =
        documents.iter().map(Vec::len).sum::<usize>() as f64 / documents.len().max(1) as f64;
    let mut scored: Vec<(usize, f64)> = documents
        .iter()
        .enumerate()
        .map(|(i, document)| {
            let mut score = 0.0;
            for term in query_terms {
                let count = document.iter().filter(|t| *t == term).count() as f64;
                if count == 0.0 {
                    continue;
                }
                let df = frequency.get(term.as_str()).copied().unwrap_or(0) as f64;
                let idf = (1.0 + (documents.len() as f64 - df + 0.5) / (df + 0.5)).ln();
                score += (idf * count * (K1 + 1.0))
                    / (count + K1 * (1.0 - B + (B * document.len() as f64) / average));
            }
            (i, score)
        })
        .filter(|(_, score)| *score > 0.0)
        .collect();
    scored.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
    scored.into_iter().map(|(i, _)| i).collect()
}
