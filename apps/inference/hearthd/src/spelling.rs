//! Spells what a speech model writes the way the person wants it: each alias
//! becomes its term, and where the model's engine took no hint words, a run of
//! up to four words that sounds or reads close to a term becomes that term.
//! After T3 Code's `customWords` (MIT, `LICENSE-T3Code`).

use std::collections::BTreeMap;

/// How far a phrase may read from a term, as a share of its length.
const CLOSEST: f64 = 0.18;
/// How much less a phrase counts as far from a term that sounds the same.
const SOUNDS_THE_SAME: f64 = 0.3;
/// The most words a phrase holds.
const MOST_WORDS: usize = 4;
/// The longest phrase compared.
const LONGEST_KEY: usize = 50;
/// The shortest key that matches anything but itself.
const SHORTEST_CLOSE: usize = 4;

/// A term under one way of reading it.
struct Key {
    word: String,
    key: String,
}

/// A word of a text, by its place in the text's bytes.
struct Token {
    start: usize,
    end: usize,
}

/// A term a phrase reads close to.
struct Match {
    word: String,
    score: f64,
    suffix: String,
}

/// What a text's words are spelled by.
#[derive(Default)]
pub struct Spelling {
    keys: Vec<Key>,
    /// Each alias and term in lower case, with its term, longest first.
    spellings: Vec<(Vec<char>, String)>,
}

fn is_word_char(c: char) -> bool {
    c.is_alphanumeric()
}

/// The letters and digits of a phrase in lower case, which is how two
/// spellings of it compare.
fn key_of(phrase: &str) -> String {
    phrase
        .chars()
        .filter(|c| is_word_char(*c))
        .flat_map(char::to_lowercase)
        .collect()
}

fn is_ascii_key(key: &str) -> bool {
    !key.is_empty() && key.bytes().all(|b| b.is_ascii_alphanumeric())
}

fn is_ascii_letters(key: &str) -> bool {
    !key.is_empty() && key.bytes().all(|b| b.is_ascii_alphabetic())
}

fn soundex(key: &str) -> String {
    let code = |c: char| match c {
        'B' | 'F' | 'P' | 'V' => '1',
        'C' | 'G' | 'J' | 'K' | 'Q' | 'S' | 'X' | 'Z' => '2',
        'D' | 'T' => '3',
        'L' => '4',
        'M' | 'N' => '5',
        'R' => '6',
        _ => '0',
    };
    let upper = key.to_ascii_uppercase();
    let mut chars = upper.chars();
    let first = chars.next().unwrap_or_default();
    let mut result = first.to_string();
    let mut previous = code(first);
    for c in chars {
        let next = code(c);
        if next != '0' && next != previous {
            result.push(next);
        }
        previous = next;
    }
    format!("{result}000").chars().take(4).collect()
}

fn edit_distance(left: &str, right: &str) -> usize {
    let right: Vec<char> = right.chars().collect();
    let mut previous: Vec<usize> = (0..=right.len()).collect();
    for (at, l) in left.chars().enumerate() {
        let mut current = vec![at + 1];
        for (index, r) in right.iter().enumerate() {
            current.push(
                (current[index] + 1)
                    .min(previous[index + 1] + 1)
                    .min(previous[index] + usize::from(l != *r)),
            );
        }
        previous = current;
    }
    previous[right.len()]
}

/// Writes the term in the case of what it replaces: all capitals, or a capital
/// first where the original has one.
fn keep_case(original: &str, term: &str) -> String {
    let letters: Vec<char> = original.chars().filter(|c| c.is_alphabetic()).collect();
    if !letters.is_empty() && letters.iter().all(|c| c.is_uppercase()) {
        return term.to_uppercase();
    }
    match letters.first() {
        Some(first) if first.is_uppercase() => {
            let mut chars = term.chars();
            chars.next().map_or_else(String::new, |head| {
                head.to_uppercase().chain(chars).collect::<String>()
            })
        }
        _ => term.to_owned(),
    }
}

fn is_apostrophe(c: char) -> bool {
    matches!(c, '\'' | '\u{2019}')
}

/// The `'s` a phrase ends with, in its own characters.
fn possessive_of(phrase: &str) -> &str {
    let mut chars = phrase.char_indices().rev();
    match (chars.next(), chars.next()) {
        (Some((_, s)), Some((at, mark))) if s.eq_ignore_ascii_case(&'s') && is_apostrophe(mark) => {
            &phrase[at..]
        }
        _ => "",
    }
}

/// How many words inside a phrase end in `'s`.
fn inner_possessives(phrase: &str) -> usize {
    let chars: Vec<char> = phrase.chars().collect();
    chars
        .windows(3)
        .filter(|w| is_apostrophe(w[0]) && w[1].eq_ignore_ascii_case(&'s') && w[2].is_whitespace())
        .count()
}

/// The words of a text: letters and digits with what joins them, such as an
/// apostrophe or a hyphen, and no sign around them.
fn tokens_of(text: &str) -> Vec<Token> {
    let mut tokens = Vec::new();
    let mut at = 0;
    for part in text.split_inclusive(char::is_whitespace) {
        let word = part.trim_end();
        let trimmed = word.trim_start_matches(|c: char| !is_word_char(c));
        let start = at + (word.len() - trimmed.len());
        let inner = trimmed.trim_end_matches(|c: char| !is_word_char(c));
        at += part.len();
        let joined = inner
            .chars()
            .all(|c| is_word_char(c) || is_apostrophe(c) || c == '-');
        if !inner.is_empty() && joined {
            tokens.push(Token {
                start,
                end: start + inner.len(),
            });
        }
    }
    tokens
}

impl Spelling {
    /// `words` are close-matched where `close` says so, as the terms of an
    /// engine that took no hint words; `aliases` names what the model may write
    /// for each term.
    pub fn new(
        words: Option<&[String]>,
        aliases: Option<&BTreeMap<String, Vec<String>>>,
        close: bool,
    ) -> Self {
        let mut keys = Vec::new();
        if close {
            for word in words.unwrap_or_default() {
                let mut read = vec![key_of(word)];
                if word.contains('&') {
                    read.push(key_of(&word.replace('&', " and ")));
                }
                read.dedup();
                keys.extend(
                    read.into_iter()
                        .filter(|key| is_ascii_key(key))
                        .map(|key| Key {
                            word: word.clone(),
                            key,
                        }),
                );
            }
        }
        let mut spellings: Vec<(Vec<char>, String)> = Vec::new();
        for (term, others) in aliases.into_iter().flatten() {
            for spelling in others.iter().chain(std::iter::once(term)) {
                let lower = spelling.to_lowercase().chars().collect();
                spellings.push((lower, term.clone()));
            }
        }
        spellings.sort_by_key(|(spelling, _)| std::cmp::Reverse(spelling.len()));
        Self { keys, spellings }
    }

    pub fn is_empty(&self) -> bool {
        self.keys.is_empty() && self.spellings.is_empty()
    }

    fn best(&self, phrase: &str) -> Option<Match> {
        let key = key_of(phrase);
        let suffix = possessive_of(phrase);
        let stem = if suffix.is_empty() {
            key.as_str()
        } else {
            &key[..key.len() - 1]
        };
        if !is_ascii_key(stem) || stem.len() > LONGEST_KEY {
            return None;
        }
        let inner = inner_possessives(phrase);
        let mut best: Option<Match> = None;
        for custom in &self.keys {
            if inner > 0 && inner > inner_possessives(&custom.word) {
                continue;
            }
            let keep_suffix = !suffix.is_empty() && possessive_of(&custom.word).is_empty();
            let candidate = if keep_suffix { stem } else { key.as_str() };
            let shortest = candidate.len().min(custom.key.len());
            if shortest < SHORTEST_CLOSE && candidate != custom.key {
                continue;
            }
            let longest = candidate.len().max(custom.key.len());
            let apart = candidate.len().abs_diff(custom.key.len()) as f64;
            if apart > (longest as f64 * 0.25).max(2.0) {
                continue;
            }
            let distance = edit_distance(candidate, &custom.key) as f64 / longest as f64;
            let same_sound = is_ascii_letters(candidate)
                && is_ascii_letters(&custom.key)
                && soundex(candidate) == soundex(&custom.key);
            let score = if same_sound {
                distance * SOUNDS_THE_SAME
            } else {
                distance
            };
            if score < CLOSEST && best.as_ref().is_none_or(|b| score < b.score) {
                best = Some(Match {
                    word: custom.word.clone(),
                    score,
                    suffix: if keep_suffix {
                        suffix.to_owned()
                    } else {
                        String::new()
                    },
                });
            }
        }
        best
    }

    /// Puts the terms a text's phrases read close to in their place.
    fn closest(&self, text: &str) -> String {
        if self.keys.is_empty() {
            return text.to_owned();
        }
        let tokens = tokens_of(text);
        let mut output = String::new();
        let mut cursor = 0;
        let mut index = 0;
        while index < tokens.len() {
            let mut best: Option<(Match, usize)> = None;
            for count in (1..=MOST_WORDS.min(tokens.len() - index)).rev() {
                let slice = &tokens[index..index + count];
                let spaces_only = slice.windows(2).all(|pair| {
                    let between = &text[pair[0].end..pair[1].start];
                    !between.is_empty() && between.chars().all(|c| c.is_whitespace() && c != '\n')
                });
                if !spaces_only {
                    continue;
                }
                let phrase = &text[slice[0].start..slice[count - 1].end];
                if let Some(found) = self.best(phrase) {
                    let better = best.as_ref().is_none_or(|(held, held_count)| {
                        found.score < held.score
                            || (found.score == held.score && count < *held_count)
                    });
                    if better {
                        best = Some((found, count));
                    }
                }
            }
            let Some((found, count)) = best else {
                index += 1;
                continue;
            };
            let first = &tokens[index];
            output.push_str(&text[cursor..first.start]);
            output.push_str(&keep_case(&text[first.start..first.end], &found.word));
            output.push_str(&found.suffix);
            cursor = tokens[index + count - 1].end;
            index += count;
        }
        output.push_str(&text[cursor..]);
        output
    }

    /// The text with each alias as its term, and the rest read for close terms.
    pub fn correct(&self, text: &str) -> String {
        if self.spellings.is_empty() {
            return self.closest(text);
        }
        let chars: Vec<(usize, char)> = text.char_indices().collect();
        let lower: Vec<char> = chars
            .iter()
            .map(|(_, c)| c.to_lowercase().next().unwrap_or(*c))
            .collect();
        let edge = |at: usize| chars.get(at).is_none_or(|(_, c)| !is_word_char(*c));
        let mut output = String::new();
        let mut cursor = 0;
        let mut at = 0;
        while at < chars.len() {
            let before = at == 0 || edge(at - 1);
            let found = before
                .then(|| {
                    self.spellings.iter().find(|(spelling, _)| {
                        lower[at..].starts_with(spelling) && edge(at + spelling.len())
                    })
                })
                .flatten();
            let Some((spelling, term)) = found else {
                at += 1;
                continue;
            };
            output.push_str(&self.closest(&text[cursor..chars[at].0]));
            output.push_str(term);
            at += spelling.len();
            cursor = chars.get(at).map_or(text.len(), |(place, _)| *place);
        }
        output.push_str(&self.closest(&text[cursor..]));
        output
    }
}
