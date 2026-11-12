//! Calls a model wrote out of form, read as the calls it meant. A call
//! written in the words of a reply is read by the syntaxes of
//! `call_syntaxes.json`, and runs only as the reply's own call: markup that
//! ends the reply, outside a fenced code block, and that no message the
//! model was sent holds. One written with no marker runs only for a core
//! tool that reads. Arguments are read as JSON with single quotes, bare
//! keys, trailing commas, Python's literals, raw line breaks and a second
//! encoding, then set to the types the tool's schema names; a JSON string
//! goes to a tool's only string argument. A name is matched across letter
//! case and `-`/`_` when one tool matches. Arguments that end before they
//! close were cut off, and are never repaired.

use std::sync::{Arc, LazyLock};

use ports::contract::app::JsonSchemaObject;
use ports::contract::session::ToolCall;
use serde::Deserialize;
use serde_json::{Map, Value};
use toolkit::js;

use crate::tools::Tool;

/// The core tools a call with no marker may reach: those that only read.
const READ_ONLY: [&str; 4] = ["read", "find", "grep", "tool_search"];

/// The deepest nesting of lists and objects the relaxed reader takes.
const MAX_DEPTH: usize = 64;

/// The names and the arguments of the calls one markup holds.
type Found = Vec<(String, Value)>;

#[derive(Deserialize)]
struct Syntax {
    /// The marker a call starts with; none for a call written as bare JSON.
    open: Option<String>,
    /// The marker after a name written right after `open`.
    named: Option<String>,
    /// The marker a call ends with; none where the call ends with its body.
    close: Option<String>,
    body: Body,
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
enum Body {
    /// JSON objects, or a list of them, holding the name under `name` and
    /// the arguments under the first of `arguments` they hold.
    Json {
        name: String,
        arguments: Vec<String>,
    },
    /// The arguments as one JSON object, its strings quoted by `quote`
    /// where the syntax writes its own quote.
    Object { quote: Option<String> },
    /// Each argument as `open` key `key` value `close`.
    Parameters {
        open: String,
        key: String,
        close: String,
    },
}

static SYNTAXES: LazyLock<Vec<Syntax>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("call_syntaxes.json")).expect("the call syntaxes parse")
});

/// What the model wrote of a call that runs in another form.
#[derive(Clone)]
pub(crate) struct Wrote {
    pub name: String,
    /// The arguments as written, or the markup of a call written in the
    /// words of the reply.
    pub arguments: String,
    pub written: bool,
}

/// The markers the call syntaxes open, close and end an argument with.
static MARKERS: LazyLock<Vec<&'static str>> = LazyLock::new(|| {
    SYNTAXES
        .iter()
        .flat_map(|s| {
            let parameter = match &s.body {
                Body::Parameters { close, .. } => Some(close.as_str()),
                _ => None,
            };
            [s.open.as_deref(), s.close.as_deref(), parameter]
                .into_iter()
                .flatten()
        })
        .collect()
});

/// Whether a text holds a marker of a call syntax.
fn has_marker(text: &str) -> bool {
    MARKERS.iter().any(|marker| text.contains(marker))
}

/// Whether a text holds nothing but white space and the markers of call
/// syntaxes.
fn blank(text: &str) -> bool {
    let rest = MARKERS
        .iter()
        .fold(text.to_string(), |rest, marker| rest.replace(marker, ""));
    js::trim(&rest).is_empty()
}

/// Whether a text holds a marker of a call syntax on a line that `view`,
/// the texts of the messages the model was sent, does not hold.
pub(crate) fn own_markup(text: &str, view: &[&str]) -> bool {
    text.lines()
        .any(|line| has_marker(line) && !view.iter().any(|t| holds(t, &forms(line))))
}

/// Whether calls a reply wrote are copied from what the model read: one
/// text of `view` holds every line of their markup, or holds the marker of
/// a call syntax with the name of each call and every line of every value
/// of its arguments, however the copy lays them out.
fn quoted(markup: &str, calls: &[(String, Value)], view: &[&str]) -> bool {
    let written = forms(markup);
    let mut said = Vec::new();
    for (name, arguments) in calls {
        said.push(name.clone());
        values_of(arguments, &mut said);
    }
    let said: Vec<(String, String)> = said.iter().flat_map(|value| forms(value)).collect();
    view.iter()
        .any(|text| holds(text, &written) || (has_marker(text) && holds(text, &said)))
}

/// Whether a text holds every one of the lines, each as it stands or as a
/// JSON string writes it.
fn holds(text: &str, lines: &[(String, String)]) -> bool {
    lines
        .iter()
        .all(|(line, json)| text.contains(line.as_str()) || text.contains(json.as_str()))
}

/// The lines of a text that hold more than white space, trimmed, each with
/// the form a JSON string writes it in.
fn forms(text: &str) -> Vec<(String, String)> {
    text.lines()
        .map(js::trim)
        .filter(|line| !line.is_empty())
        .map(|line| {
            let json = js::stringify(&Value::String(line.to_string()));
            (line.to_string(), json[1..json.len() - 1].to_string())
        })
        .collect()
}

/// Every string, number and truth value a JSON value holds, as text.
fn values_of(value: &Value, out: &mut Vec<String>) {
    match value {
        Value::String(text) => out.push(text.clone()),
        Value::Number(number) => out.push(number.to_string()),
        Value::Bool(truth) => out.push(truth.to_string()),
        Value::Array(items) => items.iter().for_each(|item| values_of(item, out)),
        Value::Object(map) => map.values().for_each(|item| values_of(item, out)),
        Value::Null => {}
    }
}

/// The byte ranges of a text's fenced code blocks, each from its opening
/// fence to the end of its closing one, or to the end of the text.
fn code_blocks(text: &str) -> Vec<(usize, usize)> {
    let mut out = Vec::new();
    let mut open: Option<(usize, char, usize)> = None;
    let mut at = 0;
    for line in text.split_inclusive('\n') {
        let start = at;
        at += line.len();
        let body = line.trim_start_matches(' ');
        let Some(mark) = body.chars().next().filter(|c| *c == '`' || *c == '~') else {
            continue;
        };
        let run = body.chars().take_while(|c| *c == mark).count();
        if run < 3 {
            continue;
        }
        match open {
            None => open = Some((start, mark, run)),
            Some((from, held, length))
                if held == mark && run >= length && js::trim(&body[run..]).is_empty() =>
            {
                out.push((from, at));
                open = None;
            }
            Some(_) => {}
        }
    }
    if let Some((from, ..)) = open {
        out.push((from, text.len()));
    }
    out
}

/// The calls a reply wrote in its words, each as it runs with what the
/// model wrote, and the words before those calls. A call runs only where
/// its markup ends the reply, with nothing but white space and stray
/// markers after it or between it and the next call that runs, outside a
/// fenced code block, and where no text of `view` holds it; any other
/// markup stays in the words.
pub(crate) fn written_calls(
    text: &str,
    tools: &[Arc<Tool>],
    view: &[&str],
) -> (String, Vec<(ToolCall, Option<Wrote>)>) {
    let mut spans: Vec<(usize, usize, Found)> = Vec::new();
    for syntax in SYNTAXES.iter() {
        let Some(open) = &syntax.open else {
            continue;
        };
        let mut at = 0;
        while let Some(found) = text[at..].find(open.as_str()) {
            let start = at + found;
            at = start + open.len();
            if spans.iter().any(|(s, e, _)| start >= *s && start < *e) {
                continue;
            }
            let Some((end, calls)) = marked(text, at, syntax) else {
                continue;
            };
            spans.push((start, end, calls));
            at = end;
        }
    }
    if spans.is_empty() {
        return bare(text, tools, view);
    }
    spans.sort_by_key(|(start, ..)| *start);
    let mut whole: Vec<(usize, usize, Found)> = Vec::new();
    for (start, end, found) in spans {
        let (start, end) = wrapped(text, start, end);
        if whole.last().is_none_or(|(_, last, _)| start >= *last) {
            whole.push((start, end, found));
        }
    }
    let blocks = code_blocks(text);
    let mut first = whole.len();
    let mut tail = text.len();
    for (at, (start, end, found)) in whole.iter().enumerate().rev() {
        let own = blank(&text[*end..tail])
            && !blocks.iter().any(|(from, to)| start >= from && start < to)
            && !quoted(&text[*start..*end], found, view);
        if !own {
            break;
        }
        first = at;
        tail = *start;
    }
    let Some(&(from, ..)) = whole.get(first) else {
        return (text.to_string(), Vec::new());
    };
    let calls = whole
        .drain(first..)
        .flat_map(|(start, end, found)| {
            let markup = &text[start..end];
            found
                .into_iter()
                .map(move |(name, arguments)| ran(&name, arguments, markup, tools))
        })
        .collect();
    (js::trim(&text[..from]).to_string(), calls)
}

/// A call of one syntax whose opening marker ends at `at`: where it ends,
/// and its names and arguments; none for a call cut off or out of form.
fn marked(text: &str, at: usize, syntax: &Syntax) -> Option<(usize, Found)> {
    let mut cursor = at;
    let name = match &syntax.named {
        Some(after) => {
            let rest = &text[cursor..];
            let len = rest
                .find(|c: char| !(c.is_alphanumeric() || "_-.".contains(c)))
                .unwrap_or(rest.len());
            let name = &rest[..len];
            if name.is_empty() || !rest[len..].starts_with(after.as_str()) {
                return None;
            }
            cursor += len + after.len();
            Some(name.to_string())
        }
        None => None,
    };
    let (body, end) = match &syntax.close {
        Some(close) => {
            let len = text[cursor..].find(close.as_str())?;
            (&text[cursor..cursor + len], cursor + len + close.len())
        }
        None => {
            let lead = text[cursor..].len() - text[cursor..].trim_start().len();
            let len = json_extent(&text[cursor + lead..])?;
            (&text[cursor..cursor + lead + len], cursor + lead + len)
        }
    };
    let calls = match (&syntax.body, name) {
        (Body::Json { name, arguments }, None) => json_calls(body, name, arguments)?,
        (Body::Object { quote }, Some(name)) => {
            let body = match quote {
                Some(quote) => requoted(body, quote),
                None => body.to_string(),
            };
            let object = relaxed(js::trim(&body)).filter(Value::is_object)?;
            vec![(name, object)]
        }
        (Body::Parameters { open, key, close }, Some(name)) => {
            vec![(name, Value::Object(parameters(body, open, key, close)?))]
        }
        _ => return None,
    };
    Some((end, calls))
}

/// A call's span grown over the markers of another syntax that wrap it
/// with nothing but white space between.
fn wrapped(text: &str, start: usize, end: usize) -> (usize, usize) {
    let before = text[..start].trim_end();
    let after = text[end..].trim_start();
    for syntax in SYNTAXES.iter() {
        if let (Some(open), Some(close)) = (&syntax.open, &syntax.close)
            && before.ends_with(open.as_str())
            && after.starts_with(close.as_str())
        {
            let start = before.len() - open.len();
            let end = text.len() - after.len() + close.len();
            return (start, end);
        }
    }
    (start, end)
}

/// A reply whose whole words, or a fenced block that is all of them, are
/// calls as bare JSON that no text of `view` holds: the calls, where each
/// names a tool that a call with no marker may reach.
fn bare(
    text: &str,
    tools: &[Arc<Tool>],
    view: &[&str],
) -> (String, Vec<(ToolCall, Option<Wrote>)>) {
    let none = || (text.to_string(), Vec::new());
    let mut body = js::trim(text);
    if let Some(fenced) = body.strip_prefix("```") {
        let Some(inner) = fenced.split_once('\n').map(|(_, rest)| rest) else {
            return none();
        };
        let Some(inner) = js::trim(inner).strip_suffix("```") else {
            return none();
        };
        body = js::trim(inner);
    }
    if !body.starts_with(['{', '[']) {
        return none();
    }
    let Some(found) = SYNTAXES.iter().find_map(|s| match (&s.open, &s.body) {
        (None, Body::Json { name, arguments }) => json_calls(body, name, arguments),
        _ => None,
    }) else {
        return none();
    };
    let reachable = found.iter().all(|(name, _)| {
        tool_named(name, tools).is_some_and(|t| t.source.is_none() && READ_ONLY.contains(&t.name()))
    });
    if !reachable || quoted(text, &found, view) {
        return none();
    }
    let calls = found
        .into_iter()
        .map(|(name, arguments)| ran(&name, arguments, text, tools))
        .collect();
    (String::new(), calls)
}

/// The calls a JSON body holds: an object or a list of objects with a
/// name.
fn json_calls(body: &str, name: &str, arguments: &[String]) -> Option<Found> {
    let items = match relaxed(js::trim(body))? {
        Value::Array(items) => items,
        one => vec![one],
    };
    if items.is_empty() {
        return None;
    }
    items
        .into_iter()
        .map(|item| {
            let item = item.as_object()?;
            let named = item.get(name)?.as_str().filter(|n| !n.is_empty())?;
            let given = arguments
                .iter()
                .find_map(|key| item.get(key))
                .cloned()
                .unwrap_or_else(|| Value::Object(Map::new()));
            let given = match given {
                Value::String(text) => relaxed(&text)
                    .filter(Value::is_object)
                    .unwrap_or(Value::String(text)),
                other => other,
            };
            Some((named.to_string(), given))
        })
        .collect()
}

/// Tagged arguments, each value without the line break on either side.
fn parameters(body: &str, open: &str, key: &str, close: &str) -> Option<Map<String, Value>> {
    let mut out = Map::new();
    let mut rest = body;
    while let Some(at) = rest.find(open) {
        if !js::trim(&rest[..at]).is_empty() {
            return None;
        }
        rest = &rest[at + open.len()..];
        let k = rest.find(key)?;
        let name = rest[..k].to_string();
        rest = &rest[k + key.len()..];
        let c = rest.find(close)?;
        let value = &rest[..c];
        let value = value.strip_prefix('\n').unwrap_or(value);
        let value = value.strip_suffix('\n').unwrap_or(value);
        out.insert(name, Value::String(value.to_string()));
        rest = &rest[c + close.len()..];
    }
    js::trim(rest).is_empty().then_some(out)
}

/// A body whose strings a syntax quotes with its own token, in JSON's
/// quotes.
fn requoted(body: &str, quote: &str) -> String {
    body.split(quote)
        .enumerate()
        .map(|(i, part)| {
            if i % 2 == 1 {
                part.replace('\\', "\\\\").replace('"', "\\\"")
            } else {
                part.to_string()
            }
        })
        .collect::<Vec<_>>()
        .join("\"")
}

/// A written call as it runs, with the markup the model wrote.
fn ran(
    name: &str,
    arguments: Value,
    markup: &str,
    tools: &[Arc<Tool>],
) -> (ToolCall, Option<Wrote>) {
    let tool = tool_named(name, tools);
    let arguments = fitted(arguments, tool.map(|t| &t.definition.parameters));
    (
        ToolCall {
            id: String::new(),
            name: tool.map_or(name, |t| t.name()).to_string(),
            arguments: js::stringify(&arguments),
        },
        Some(Wrote {
            name: name.to_string(),
            arguments: markup.to_string(),
            written: true,
        }),
    )
}

/// A call the engine read as it runs: its name matched to a tool and its
/// arguments read, where the model wrote either out of form, with what it
/// wrote.
pub(crate) fn repaired(call: &ToolCall, tools: &[Arc<Tool>]) -> (ToolCall, Option<Wrote>) {
    let tool = tool_named(&call.name, tools);
    let name = tool.map_or(call.name.as_str(), |t| t.name());
    let text = js::trim(&call.arguments);
    let arguments = if text.is_empty() || cut_off(text) {
        None
    } else {
        relaxed(text).map(|value| {
            let fitted = fitted(value, tool.map(|t| &t.definition.parameters));
            let strict = serde_json::from_str::<Value>(text).ok();
            (strict.as_ref() != Some(&fitted)).then(|| js::stringify(&fitted))
        })
    }
    .flatten();
    if name == call.name && arguments.is_none() {
        return (call.clone(), None);
    }
    (
        ToolCall {
            id: call.id.clone(),
            name: name.to_string(),
            arguments: arguments.unwrap_or_else(|| call.arguments.clone()),
        },
        Some(Wrote {
            name: call.name.clone(),
            arguments: call.arguments.clone(),
            written: false,
        }),
    )
}

/// The tool a name names: the one of that name, else the one tool whose
/// name differs from it only in letter case and `-` for `_`.
fn tool_named<'a>(name: &str, tools: &'a [Arc<Tool>]) -> Option<&'a Arc<Tool>> {
    let folded = |n: &str| n.to_lowercase().replace('-', "_");
    tools.iter().find(|t| t.name() == name).or_else(|| {
        let key = folded(name);
        let mut alike = tools.iter().filter(|t| folded(t.name()) == key);
        let one = alike.next()?;
        alike.next().is_none().then_some(one)
    })
}

/// Arguments in the types a schema's properties name: a JSON string as the
/// only string argument, and a string read as the number, the truth value,
/// the list or the object its property names.
fn fitted(arguments: Value, schema: Option<&JsonSchemaObject>) -> Value {
    let properties = schema
        .and_then(|s| s.get("properties"))
        .and_then(Value::as_object);
    let kind = |key: &str| {
        properties
            .and_then(|p| p.get(key))
            .and_then(|p| p.get("type"))
            .and_then(Value::as_str)
    };
    let mut object = match arguments {
        Value::Object(object) => object,
        Value::String(text) => {
            let strings: Vec<&String> = properties
                .into_iter()
                .flatten()
                .filter(|(key, _)| kind(key) == Some("string"))
                .map(|(key, _)| key)
                .collect();
            match strings.as_slice() {
                [only] => Map::from_iter([((*only).clone(), Value::String(text))]),
                _ => return Value::String(text),
            }
        }
        other => return other,
    };
    for (key, value) in object.iter_mut() {
        let fixed = match (kind(key), &*value) {
            (Some("integer" | "number"), Value::String(text)) => {
                let text = js::trim(text);
                text.parse::<i64>().map(Value::from).ok().or_else(|| {
                    text.parse::<f64>()
                        .ok()
                        .filter(|_| kind(key) == Some("number"))
                        .and_then(serde_json::Number::from_f64)
                        .map(Value::Number)
                })
            }
            (Some("boolean"), Value::String(text)) => {
                match js::trim(text).to_lowercase().as_str() {
                    "true" => Some(Value::Bool(true)),
                    "false" => Some(Value::Bool(false)),
                    _ => None,
                }
            }
            (Some("array"), Value::String(text)) => relaxed(text).filter(Value::is_array),
            (Some("object"), Value::String(text)) => relaxed(text).filter(Value::is_object),
            (Some("string"), Value::Number(n)) => Some(Value::String(n.to_string())),
            (Some("string"), Value::Bool(b)) => Some(Value::String(b.to_string())),
            _ => None,
        };
        if let Some(fixed) = fixed {
            *value = fixed;
        }
    }
    Value::Object(object)
}

/// Whether arguments end inside a string, an object or a list.
fn cut_off(text: &str) -> bool {
    let text = js::trim(text);
    text.starts_with(['{', '[']) && json_extent(text).is_none()
}

/// The length of the object or list a text starts with, read with either
/// quote; none where it does not close.
fn json_extent(text: &str) -> Option<usize> {
    if !text.starts_with(['{', '[']) {
        return None;
    }
    let mut depth = 0usize;
    let mut quote: Option<char> = None;
    let mut escaped = false;
    for (at, c) in text.char_indices() {
        match quote {
            Some(_) if escaped => escaped = false,
            Some(_) if c == '\\' => escaped = true,
            Some(q) if c == q => quote = None,
            Some(_) => {}
            None if c == '"' || c == '\'' => quote = Some(c),
            None if c == '{' || c == '[' => depth += 1,
            None if c == '}' || c == ']' => {
                depth = depth.checked_sub(1)?;
                if depth == 0 {
                    return Some(at + 1);
                }
            }
            None => {}
        }
    }
    None
}

/// A value read as JSON, or as the JSON a model meant; none where the text
/// is neither.
pub(crate) fn relaxed(text: &str) -> Option<Value> {
    if let Ok(value) = serde_json::from_str::<Value>(text) {
        return Some(unwrapped(value));
    }
    let mut reader = Relaxed {
        chars: text.chars().collect(),
        at: 0,
        depth: 0,
    };
    let value = reader.value()?;
    reader.space();
    (reader.at == reader.chars.len()).then(|| unwrapped(value))
}

/// A JSON string that holds an object or a list, as that object or list.
fn unwrapped(value: Value) -> Value {
    match value {
        Value::String(text) if js::trim(&text).starts_with(['{', '[']) => {
            match serde_json::from_str::<Value>(&text) {
                Ok(inner @ (Value::Object(_) | Value::Array(_))) => inner,
                _ => Value::String(text),
            }
        }
        other => other,
    }
}

struct Relaxed {
    chars: Vec<char>,
    at: usize,
    /// How many lists and objects the reader is inside.
    depth: usize,
}

impl Relaxed {
    fn peek(&self) -> Option<char> {
        self.chars.get(self.at).copied()
    }

    fn bump(&mut self) -> Option<char> {
        let c = self.peek()?;
        self.at += 1;
        Some(c)
    }

    fn space(&mut self) {
        while self.peek().is_some_and(char::is_whitespace) {
            self.at += 1;
        }
    }

    fn value(&mut self) -> Option<Value> {
        self.space();
        match self.peek()? {
            '{' | '[' if self.depth == MAX_DEPTH => None,
            '{' => self.nested(Self::object),
            '[' => self.nested(Self::list),
            '"' | '\'' => self.string().map(Value::String),
            c if c == '-' || c == '+' || c == '.' || c.is_ascii_digit() => self.number(),
            _ => match self.word().as_str() {
                "true" | "True" => Some(Value::Bool(true)),
                "false" | "False" => Some(Value::Bool(false)),
                "null" | "None" => Some(Value::Null),
                _ => None,
            },
        }
    }

    fn nested(&mut self, read: fn(&mut Self) -> Option<Value>) -> Option<Value> {
        self.depth += 1;
        let value = read(self);
        self.depth -= 1;
        value
    }

    fn object(&mut self) -> Option<Value> {
        self.bump();
        let mut out = Map::new();
        loop {
            self.space();
            match self.peek()? {
                '}' => {
                    self.bump();
                    return Some(Value::Object(out));
                }
                '"' | '\'' => {
                    let key = self.string()?;
                    out.insert(key, self.after_key()?);
                }
                _ => {
                    let key = self.word();
                    if key.is_empty() {
                        return None;
                    }
                    out.insert(key, self.after_key()?);
                }
            }
            self.space();
            match self.peek()? {
                ',' => {
                    self.bump();
                }
                '}' => {}
                _ => return None,
            }
        }
    }

    fn after_key(&mut self) -> Option<Value> {
        self.space();
        (self.bump()? == ':').then_some(())?;
        self.value()
    }

    fn list(&mut self) -> Option<Value> {
        self.bump();
        let mut out = Vec::new();
        loop {
            self.space();
            if self.peek()? == ']' {
                self.bump();
                return Some(Value::Array(out));
            }
            out.push(self.value()?);
            self.space();
            match self.peek()? {
                ',' => {
                    self.bump();
                }
                ']' => {}
                _ => return None,
            }
        }
    }

    fn string(&mut self) -> Option<String> {
        let quote = self.bump()?;
        let mut out = String::new();
        loop {
            let c = self.bump()?;
            if c == quote {
                return Some(out);
            }
            if c != '\\' {
                out.push(c);
                continue;
            }
            match self.bump()? {
                'n' => out.push('\n'),
                't' => out.push('\t'),
                'r' => out.push('\r'),
                'b' => out.push('\u{8}'),
                'f' => out.push('\u{c}'),
                'u' => {
                    let hex: String = (0..4).filter_map(|_| self.bump()).collect();
                    out.push(char::from_u32(u32::from_str_radix(&hex, 16).ok()?)?);
                }
                other => out.push(other),
            }
        }
    }

    fn number(&mut self) -> Option<Value> {
        let start = self.at;
        while self
            .peek()
            .is_some_and(|c| c.is_ascii_digit() || "+-.eE".contains(c))
        {
            self.at += 1;
        }
        let text: String = self.chars[start..self.at].iter().collect();
        let text = text.strip_prefix('+').unwrap_or(&text);
        text.parse::<i64>()
            .map(Value::from)
            .ok()
            .or_else(|| serde_json::Number::from_f64(text.parse().ok()?).map(Value::Number))
    }

    fn word(&mut self) -> String {
        let start = self.at;
        while self
            .peek()
            .is_some_and(|c| c.is_alphanumeric() || c == '_' || c == '$' || c == '-')
        {
            self.at += 1;
        }
        self.chars[start..self.at].iter().collect()
    }
}
