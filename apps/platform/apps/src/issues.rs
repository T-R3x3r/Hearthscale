//! The problems the generated manifest schema finds, worded and ordered as
//! the TypeScript platform's parser words them: an object's fields in the
//! order the manifest declares them, each with its own problems, then the
//! object's unknown keys; a custom message where the manifest gives one;
//! the default words of each check otherwise.

use std::collections::HashSet;
use std::sync::LazyLock;

use contract::app::Manifest;
use contract::schema::written;
use jsonschema::error::{ValidationError, ValidationErrorKind};
use jsonschema::paths::LocationSegment;
use jsonschema::{Validator, draft7};
use serde_json::Value;

use crate::js::number_words;
use crate::manifest::reachable_url;

/// The schema document and the validator of the manifest.
struct ManifestSchema {
    document: Value,
    validator: Validator,
}

static MANIFEST_SCHEMA: LazyLock<ManifestSchema> = LazyLock::new(|| {
    let document = written::<Manifest>().to_value();
    let validator = draft7::new(&document).expect("the manifest schema compiles");
    ManifestSchema {
        document,
        validator,
    }
});

/// One problem, at a field.
struct Issue {
    at: Vec<String>,
    words: String,
    /// The object's unknown keys, which follow every other problem of the
    /// object.
    unknown: bool,
}

impl Issue {
    fn line(&self) -> String {
        if self.at.is_empty() {
            self.words.clone()
        } else {
            format!("\"{}\" {}", self.at.join("."), self.words)
        }
    }
}

fn segments(error: &ValidationError) -> Vec<String> {
    error
        .instance_path()
        .iter()
        .map(|segment| match segment {
            LocationSegment::Property(name) => name.into_owned(),
            LocationSegment::Index(i) => i.to_string(),
        })
        .collect()
}

/// The schema node a `$ref` names, or the node itself.
fn resolved<'a>(document: &'a Value, node: &'a Value) -> &'a Value {
    match node.get("$ref").and_then(Value::as_str) {
        Some(reference) => document
            .pointer(reference.trim_start_matches('#'))
            .map_or(node, |target| resolved(document, target)),
        None => node,
    }
}

/// Whether a branch of a union is the one a value takes: its type fits
/// and every constant it fixes is the value's.
fn fits(branch: &Value, value: Option<&Value>) -> bool {
    let constants = branch
        .get("properties")
        .and_then(Value::as_object)
        .is_none_or(|properties| {
            properties.iter().all(|(key, field)| {
                field
                    .get("const")
                    .is_none_or(|c| value.and_then(|v| v.get(key)) == Some(c))
            })
        });
    let typed = match branch.get("type").and_then(Value::as_str) {
        Some("object") => value.is_some_and(Value::is_object),
        Some("array") => value.is_some_and(Value::is_array),
        Some("string") => value.is_some_and(Value::is_string),
        _ => true,
    };
    constants && typed
}

/// The node a value is checked against, through `$ref` and into the branch
/// of a union it takes.
fn node_for<'a>(document: &'a Value, node: &'a Value, value: Option<&Value>) -> &'a Value {
    let node = resolved(document, node);
    let branches = node
        .get("oneOf")
        .or_else(|| node.get("anyOf"))
        .and_then(Value::as_array);
    match branches {
        Some(branches) => branches
            .iter()
            .map(|b| resolved(document, b))
            .find(|b| fits(b, value))
            .map_or(node, |b| node_for(document, b, value)),
        None => node,
    }
}

/// Where a problem sorts: the place of each field on its path, as the
/// manifest declares fields, as an array or a record holds its entries.
fn order_of(document: &Value, instance: &Value, issue: &Issue) -> Vec<usize> {
    let mut key = Vec::new();
    let mut node = document;
    let mut value = Some(instance);
    for segment in &issue.at {
        let current = node_for(document, node, value);
        let child = value.and_then(|v| match v {
            Value::Object(map) => map.get(segment),
            Value::Array(items) => segment.parse::<usize>().ok().and_then(|i| items.get(i)),
            _ => None,
        });
        let declared = current
            .get("properties")
            .and_then(Value::as_object)
            .and_then(|p| {
                p.keys()
                    .position(|k| k == segment)
                    .map(|i| (i, &p[segment]))
            });
        let (place, next) = match (declared, current.get("items")) {
            (Some(found), _) => found,
            (None, Some(items)) => (segment.parse().unwrap_or(usize::MAX), items),
            (None, None) => (
                value
                    .and_then(Value::as_object)
                    .and_then(|m| m.keys().position(|k| k == segment))
                    .unwrap_or(usize::MAX),
                current.get("additionalProperties").unwrap_or(&Value::Null),
            ),
        };
        key.push(place);
        node = next;
        value = child;
    }
    if issue.unknown {
        key.push(usize::MAX);
    }
    key
}

/// The type of a value as the words name it.
fn received(value: &Value) -> &'static str {
    match value {
        Value::Null => "null",
        Value::Bool(_) => "boolean",
        Value::Number(_) => "number",
        Value::String(_) => "string",
        Value::Array(_) => "array",
        Value::Object(_) => "object",
    }
}

/// What a schema node expects, as the type words name it.
fn expected(node: &Value, value: Option<&Value>) -> String {
    match node.get("type").and_then(Value::as_str) {
        Some("integer") => match value {
            Some(Value::Number(_)) => "int".into(),
            _ => "number".into(),
        },
        Some("object") if node.get("properties").is_none() => "record".into(),
        Some(t) => t.to_string(),
        None => "unknown".into(),
    }
}

fn json_words(value: &Value) -> String {
    match value {
        Value::Number(n) => number_words(n),
        other => other.to_string(),
    }
}

/// The words for a value outside an enum.
fn option_words(options: &[Value]) -> String {
    if let [only] = options {
        return format!("Invalid input: expected {}", json_words(only));
    }
    let listed: Vec<String> = options.iter().map(json_words).collect();
    format!("Invalid option: expected one of {}", listed.join("|"))
}

/// Whether a node's own message covers every problem of the node: a
/// literal's and a union's do; a pattern's covers only the pattern.
fn covers_all(node: &Value) -> bool {
    node.get("const").is_some() || node.get("anyOf").is_some()
}

/// The words for a field that is absent and must be present.
fn absent_words(document: &Value, node: &Value) -> String {
    let node = resolved(document, node);
    if let (true, Some(own)) = (
        covers_all(node),
        node.get("errorMessage").and_then(Value::as_str),
    ) {
        return own.to_string();
    }
    if let Some(constant) = node.get("const") {
        return format!("Invalid input: expected {}", json_words(constant));
    }
    if let Some(Value::Array(options)) = node.get("enum") {
        return option_words(options);
    }
    if node.get("type").is_some() {
        return format!(
            "Invalid input: expected {}, received undefined",
            expected(node, None)
        );
    }
    "Invalid input".into()
}

/// The property every branch of a union fixes to a constant: the
/// discriminator.
fn discriminator<'a>(document: &'a Value, branches: &'a [Value]) -> Option<&'a str> {
    let first = resolved(document, branches.first()?);
    first
        .get("properties")?
        .as_object()?
        .keys()
        .find(|key| {
            branches.iter().all(|branch| {
                resolved(document, branch)
                    .pointer(&format!("/properties/{key}/const"))
                    .is_some()
            })
        })
        .map(String::as_str)
}

/// Whether a problem stops its value's branch of a union from being the
/// one the words report: a wrong type, a missing or unknown field, a value
/// outside a list.
fn aborts(error: &ValidationError) -> bool {
    !matches!(
        error.kind(),
        ValidationErrorKind::MinLength { .. }
            | ValidationErrorKind::MaxLength { .. }
            | ValidationErrorKind::Pattern { .. }
            | ValidationErrorKind::Minimum { .. }
            | ValidationErrorKind::Maximum { .. }
            | ValidationErrorKind::ExclusiveMinimum { .. }
            | ValidationErrorKind::ExclusiveMaximum { .. }
            | ValidationErrorKind::MinItems { .. }
            | ValidationErrorKind::MaxItems { .. }
            | ValidationErrorKind::UniqueItems
            | ValidationErrorKind::MultipleOf { .. }
            | ValidationErrorKind::MinProperties { .. }
    )
}

/// The issues one validation error stands for.
fn issues_of(document: &Value, error: &ValidationError, out: &mut Vec<Issue>) {
    let at = segments(error);
    let location = error.schema_path().as_str();
    let (parent, keyword) = location.rsplit_once('/').unwrap_or(("", location));
    let node = document.pointer(parent).unwrap_or(&Value::Null);
    let own = match node.get("errorMessage") {
        Some(Value::String(words)) if covers_all(node) || keyword != "type" => Some(words.clone()),
        Some(Value::Object(words)) => words.get(keyword).and_then(Value::as_str).map(String::from),
        _ => None,
    };
    let mut push = |at: Vec<String>, words: String| {
        out.push(Issue {
            at,
            words,
            unknown: false,
        })
    };
    match error.kind() {
        ValidationErrorKind::PropertyNames { error: inner } => {
            let mut at = at;
            at.push(inner.instance().as_str().unwrap_or_default().to_string());
            push(at, "Invalid key in record".into());
        }
        ValidationErrorKind::AdditionalProperties { unexpected } => {
            let keys: Vec<String> = unexpected.iter().map(|k| format!("\"{k}\"")).collect();
            let plural = if keys.len() > 1 { "s" } else { "" };
            out.push(Issue {
                at,
                words: format!("Unrecognized key{plural}: {}", keys.join(", ")),
                unknown: true,
            });
        }
        ValidationErrorKind::Required { property } => {
            let name = property.as_str().unwrap_or_default();
            let field = node.pointer(&format!("/properties/{name}"));
            let words = field.map_or("Invalid input".into(), |f| absent_words(document, f));
            let mut at = at;
            at.push(name.to_string());
            push(at, words);
        }
        ValidationErrorKind::OneOfNotValid { context } => {
            let branches = node.get("oneOf").and_then(Value::as_array);
            let instance = error.instance();
            let Some((branches, tag)) =
                branches.and_then(|b| discriminator(document, b).map(|tag| (b, tag)))
            else {
                push(at, own.unwrap_or_else(|| "Invalid input".into()));
                return;
            };
            if !instance.is_object() {
                let words = format!(
                    "Invalid input: expected object, received {}",
                    received(instance)
                );
                push(at, words);
                return;
            }
            let tag_of = |branch: &Value| {
                resolved(document, branch)
                    .pointer(&format!("/properties/{tag}/const"))
                    .cloned()
            };
            let value = instance.get(tag);
            match branches.iter().position(|b| tag_of(b).as_ref() == value) {
                Some(i) => {
                    for inner in context.get(i).into_iter().flatten() {
                        issues_of(document, inner, out);
                    }
                }
                None => {
                    let listed: Vec<String> = branches
                        .iter()
                        .filter_map(|b| tag_of(b)?.as_str().map(|c| format!("'{c}'")))
                        .collect();
                    let mut at = at;
                    at.push(tag.to_string());
                    let words = format!(
                        "Invalid discriminator value. Expected {}",
                        listed.join(" | ")
                    );
                    push(at, words);
                }
            }
        }
        ValidationErrorKind::AnyOf { context } => {
            if let Some(own) = own {
                push(at, own);
                return;
            }
            let standing: Vec<&Vec<ValidationError>> = context
                .iter()
                .filter(|branch| !branch.iter().any(aborts))
                .collect();
            match standing.as_slice() {
                [only] => {
                    for inner in only.iter() {
                        issues_of(document, inner, out);
                    }
                }
                _ => push(at, "Invalid input".into()),
            }
        }
        _ if own.is_some() => push(at, own.unwrap_or_default()),
        ValidationErrorKind::Type { .. } => {
            if node.get("enum").is_none() && node.get("const").is_none() {
                let instance = error.instance();
                let words = format!(
                    "Invalid input: expected {}, received {}",
                    expected(node, Some(instance)),
                    received(instance)
                );
                push(at, words);
            }
        }
        ValidationErrorKind::Enum { options } => {
            push(
                at,
                option_words(options.as_array().map_or(&[], Vec::as_slice)),
            );
        }
        ValidationErrorKind::Constant { expected_value } => push(
            at,
            format!("Invalid input: expected {}", json_words(expected_value)),
        ),
        ValidationErrorKind::MinLength { limit } => push(
            at,
            format!("Too small: expected string to have >={limit} characters"),
        ),
        ValidationErrorKind::MaxLength { limit } => push(
            at,
            format!("Too big: expected string to have <={limit} characters"),
        ),
        ValidationErrorKind::MinItems { limit } => push(
            at,
            format!("Too small: expected array to have >={limit} items"),
        ),
        ValidationErrorKind::MaxItems { limit } => push(
            at,
            format!("Too big: expected array to have <={limit} items"),
        ),
        ValidationErrorKind::Minimum { limit } => {
            if node.get("exclusiveMinimum").is_none() {
                let words = format!("Too small: expected number to be >={}", json_words(limit));
                push(at, words);
            }
        }
        ValidationErrorKind::ExclusiveMinimum { limit } => push(
            at,
            format!("Too small: expected number to be >{}", json_words(limit)),
        ),
        ValidationErrorKind::Maximum { limit } => push(
            at,
            format!("Too big: expected number to be <={}", json_words(limit)),
        ),
        ValidationErrorKind::ExclusiveMaximum { limit } => push(
            at,
            format!("Too big: expected number to be <{}", json_words(limit)),
        ),
        ValidationErrorKind::MultipleOf { multiple_of } => {
            let divisor = serde_json::Number::from_f64(*multiple_of)
                .map_or_else(|| multiple_of.to_string(), |n| number_words(&n));
            push(
                at,
                format!("Invalid number: must be a multiple of {divisor}"),
            );
        }
        ValidationErrorKind::Pattern { pattern } => push(
            at,
            format!("Invalid string: must match pattern /{pattern}/"),
        ),
        _ => push(at, error.to_string()),
    }
}

/// Every problem the schema finds with a manifest, in the words and the
/// order the TypeScript platform gives them, each once. A web surface's
/// address is checked here too, because the parser checks it.
pub fn schema_issues(value: &Value) -> Vec<String> {
    let schema = &*MANIFEST_SCHEMA;
    let mut issues = Vec::new();
    for error in schema.validator.iter_errors(value) {
        issues_of(&schema.document, &error, &mut issues);
    }
    if let Some(Value::Array(surfaces)) = value.get("surfaces") {
        for (i, surface) in surfaces.iter().enumerate() {
            let web = surface.get("kind").and_then(Value::as_str) == Some("web");
            if let (true, Some(Value::String(entry))) = (web, surface.get("entry"))
                && !reachable_url(entry)
            {
                issues.push(Issue {
                    at: vec!["surfaces".into(), i.to_string(), "entry".into()],
                    words: "is not an https: address".into(),
                    unknown: false,
                });
            }
        }
    }
    let mut ordered: Vec<(Vec<usize>, Issue)> = issues
        .into_iter()
        .map(|issue| (order_of(&schema.document, value, &issue), issue))
        .collect();
    ordered.sort_by(|a, b| a.0.cmp(&b.0));
    let mut seen = HashSet::new();
    ordered
        .iter()
        .map(|(_, issue)| issue.line())
        .filter(|line| seen.insert(line.clone()))
        .collect()
}
