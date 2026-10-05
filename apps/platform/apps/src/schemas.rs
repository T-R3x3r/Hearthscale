//! JSON Schema checks for the schemas a manifest declares: a tool's input
//! and output, an agent's result, the settings. Draft 2020-12 schemas,
//! which name it in `$schema`, compile as 2020-12; every other schema
//! compiles as draft-07, the dialect MCP servers write. Formats are
//! checked. A problem is worded as the TypeScript platform words it.

use std::collections::HashMap;
use std::sync::LazyLock;

use jsonschema::error::{TypeKind, ValidationError, ValidationErrorKind};
use jsonschema::paths::{Location, LocationSegment};
use jsonschema::{Keyword, Validator, draft7, draft202012};
use referencing::{SPECIFICATIONS, uri};
use serde_json::{Map, Value, json};

use crate::js::number_words;

fn is_2020(schema: &Map<String, Value>) -> bool {
    schema
        .get("$schema")
        .and_then(Value::as_str)
        .is_some_and(|s| s.contains("2020-12"))
}

/// A JSON pointer as the slash path the words name.
fn pointer_words(error: &ValidationError) -> String {
    error.instance_path().as_str().to_string()
}

/// The dotted field a problem is at, or empty at the top.
fn dotted(error: &ValidationError) -> String {
    error
        .instance_path()
        .as_str()
        .split('/')
        .skip(1)
        .map(|part| part.replace("~1", "/").replace("~0", "~"))
        .collect::<Vec<_>>()
        .join(".")
}

fn limit_words(limit: &Value) -> String {
    match limit {
        Value::Number(n) => number_words(n),
        other => other.to_string(),
    }
}

/// The types a type problem names, in the order its schema lists them. A
/// list of more than one type comes only from the meta-schemas, which list
/// `["object", "boolean"]` wherever they list more than one; the settings
/// values are checked against a single type each.
fn type_words(kind: &TypeKind) -> String {
    match kind {
        TypeKind::Single(t) => t.to_string(),
        TypeKind::Multiple(ts) => {
            let mut names: Vec<String> = ts.iter().map(|t| t.to_string()).collect();
            names.sort_by_key(|name| name != "object");
            names.join(",")
        }
    }
}

/// Problems flattened into the order the words list them: a union's
/// branch problems come before the union's own.
fn flattened<'a, 'e>(
    errors: impl IntoIterator<Item = &'a ValidationError<'e>>,
) -> Vec<&'a ValidationError<'e>>
where
    'e: 'a,
{
    let mut listed: Vec<&ValidationError> = errors.into_iter().collect();
    items_first(&mut listed);
    let mut out = Vec::new();
    for error in listed {
        if let ValidationErrorKind::AnyOf { context }
        | ValidationErrorKind::OneOfNotValid { context } = error.kind()
        {
            out.extend(flattened(context.iter().flatten()));
        }
        out.push(error);
    }
    out
}

/// An array's items are checked before their uniqueness: a duplicate-items
/// problem follows the problems of the items after it.
fn items_first(list: &mut [&ValidationError]) {
    let mut i = 0;
    while i < list.len() {
        if matches!(list[i].kind(), ValidationErrorKind::UniqueItems) {
            let inside = format!("{}/", list[i].instance_path().as_str());
            let mut end = i + 1;
            while list
                .get(end)
                .is_some_and(|e| e.instance_path().as_str().starts_with(&inside))
            {
                end += 1;
            }
            list[i..end].rotate_left(1);
            i = end;
        } else {
            i += 1;
        }
    }
}

/// The pair of equal items a duplicate-items problem names: from the last
/// item back, the first one that repeats. Strings of an array whose items
/// are typed as strings are matched against those passed so far; any other
/// item against every item before it.
fn duplicate_pair(items: &[Value], strings: bool) -> Option<(usize, usize)> {
    if strings {
        let mut passed: HashMap<&str, usize> = HashMap::new();
        for (i, item) in items.iter().enumerate().rev() {
            let Some(text) = item.as_str() else { continue };
            if let Some(&j) = passed.get(text) {
                return Some((i, j));
            }
            passed.insert(text, i);
        }
        return None;
    }
    (0..items.len())
        .rev()
        .find_map(|i| (0..i).rev().find(|&j| items[i] == items[j]).map(|j| (i, j)))
}

/// The pair of equal items a duplicate-items problem names, or none when
/// the validator reports none: an array typed as strings whose repeated
/// items are no strings. In the meta-schemas only `stringArray` types its
/// items, as strings.
fn duplicate_of(error: &ValidationError) -> Option<(usize, usize)> {
    let strings = error
        .schema_path()
        .as_str()
        .ends_with("/stringArray/uniqueItems");
    let items = error.instance().as_array().map_or(&[][..], Vec::as_slice);
    duplicate_pair(items, strings)
}

fn duplicate_words(error: &ValidationError) -> String {
    match duplicate_of(error) {
        Some((i, j)) => {
            format!("must NOT have duplicate items (items ## {j} and {i} are identical)")
        }
        None => "must NOT have duplicate items".into(),
    }
}

/// `multipleOf` as the TypeScript platform's validator decides it: the
/// quotient must equal `parseInt` of itself, which also refuses a quotient
/// of 1e21 or more, written with an exponent.
struct MultipleOf {
    divisor: f64,
    words: String,
}

impl<'i> Keyword<'i> for MultipleOf {
    fn validate(&self, instance: &'i Value) -> Result<(), ValidationError<'i>> {
        if self.is_valid(instance) {
            Ok(())
        } else {
            Err(ValidationError::custom(self.words.clone()))
        }
    }

    fn is_valid(&self, instance: &'i Value) -> bool {
        let Some(value) = instance.as_f64() else {
            return true;
        };
        let quotient = value / self.divisor;
        self.divisor != 0.0
            && quotient.is_finite()
            && quotient.fract() == 0.0
            && quotient.abs() < 1e21
    }
}

fn multiple_of<'a>(
    _: &'a Map<String, Value>,
    value: &'a Value,
    _: Location,
) -> Result<Box<dyn for<'i> Keyword<'i>>, ValidationError<'a>> {
    let Value::Number(divisor) = value else {
        return Err(ValidationError::custom("multipleOf must be number"));
    };
    Ok(Box::new(MultipleOf {
        divisor: divisor.as_f64().unwrap_or_default(),
        words: format!("must be multiple of {}", number_words(divisor)),
    }))
}

/// Where a problem of one value sorts among the problems of the same value:
/// the keywords that apply to every type first, then those of the number,
/// the string, the array and the object, each group in its validator's
/// order.
fn keyword_rank(error: &ValidationError) -> usize {
    match error.kind() {
        ValidationErrorKind::Type { .. } => 0,
        ValidationErrorKind::Constant { .. } => 1,
        ValidationErrorKind::Enum { .. } => 2,
        ValidationErrorKind::Not { .. }
        | ValidationErrorKind::AnyOf { .. }
        | ValidationErrorKind::OneOfNotValid { .. }
        | ValidationErrorKind::OneOfMultipleValid { .. } => 3,
        ValidationErrorKind::Maximum { .. } => 10,
        ValidationErrorKind::Minimum { .. } => 11,
        ValidationErrorKind::ExclusiveMaximum { .. } => 12,
        ValidationErrorKind::ExclusiveMinimum { .. } => 13,
        ValidationErrorKind::MultipleOf { .. } | ValidationErrorKind::Custom { .. } => 14,
        ValidationErrorKind::MaxLength { .. } => 20,
        ValidationErrorKind::MinLength { .. } => 21,
        ValidationErrorKind::Pattern { .. } => 22,
        ValidationErrorKind::Format { .. } => 23,
        ValidationErrorKind::MaxItems { .. } => 30,
        ValidationErrorKind::MinItems { .. } => 31,
        ValidationErrorKind::UniqueItems => 33,
        ValidationErrorKind::MaxProperties { .. } => 40,
        ValidationErrorKind::MinProperties { .. } => 41,
        ValidationErrorKind::Required { .. } => 42,
        _ => 50,
    }
}

/// The words of one problem.
fn words(error: &ValidationError) -> String {
    match error.kind() {
        ValidationErrorKind::Type { kind } => format!("must be {}", type_words(kind)),
        ValidationErrorKind::Required { property } => format!(
            "must have required property '{}'",
            property.as_str().unwrap_or_default()
        ),
        ValidationErrorKind::AdditionalProperties { .. } => {
            "must NOT have additional properties".into()
        }
        ValidationErrorKind::Enum { .. } => "must be equal to one of the allowed values".into(),
        ValidationErrorKind::Constant { .. } => "must be equal to constant".into(),
        ValidationErrorKind::Minimum { limit } => format!("must be >= {}", limit_words(limit)),
        ValidationErrorKind::Maximum { limit } => format!("must be <= {}", limit_words(limit)),
        ValidationErrorKind::ExclusiveMinimum { limit } => {
            format!("must be > {}", limit_words(limit))
        }
        ValidationErrorKind::ExclusiveMaximum { limit } => {
            format!("must be < {}", limit_words(limit))
        }
        ValidationErrorKind::MinLength { limit } => {
            format!("must NOT have fewer than {limit} characters")
        }
        ValidationErrorKind::MaxLength { limit } => {
            format!("must NOT have more than {limit} characters")
        }
        ValidationErrorKind::MinItems { limit } => {
            format!("must NOT have fewer than {limit} items")
        }
        ValidationErrorKind::MaxItems { limit } => {
            format!("must NOT have more than {limit} items")
        }
        ValidationErrorKind::AdditionalItems { limit } => {
            format!("must NOT have more than {limit} items")
        }
        ValidationErrorKind::MinProperties { limit } => {
            format!("must NOT have fewer than {limit} properties")
        }
        ValidationErrorKind::MaxProperties { limit } => {
            format!("must NOT have more than {limit} properties")
        }
        ValidationErrorKind::Pattern { pattern } => format!("must match pattern \"{pattern}\""),
        ValidationErrorKind::Format { format } => format!("must match format \"{format}\""),
        ValidationErrorKind::MultipleOf { multiple_of } => {
            format!(
                "must be multiple of {}",
                number_words(
                    &serde_json::Number::from_f64(*multiple_of).unwrap_or_else(|| 0.into())
                )
            )
        }
        ValidationErrorKind::UniqueItems => duplicate_words(error),
        ValidationErrorKind::Custom { message, .. } => message.clone(),
        ValidationErrorKind::AnyOf { .. } => "must match a schema in anyOf".into(),
        ValidationErrorKind::OneOfNotValid { .. }
        | ValidationErrorKind::OneOfMultipleValid { .. } => {
            "must match exactly one schema in oneOf".into()
        }
        ValidationErrorKind::Not { .. } => "must NOT be valid".into(),
        ValidationErrorKind::FalseSchema => "boolean schema is false".into(),
        ValidationErrorKind::PropertyNames { .. } => "property name must be valid".into(),
        ValidationErrorKind::Contains => "must contain at least 1 valid item(s)".into(),
        _ => error.to_string(),
    }
}

/// The draft-07 meta-schema the TypeScript platform's validator ships: the
/// published one without `writeOnly`, whose `enum` takes one item or more,
/// each once. It has no `$id`, so its references resolve inside it.
static DRAFT7_META: LazyLock<Value> = LazyLock::new(|| {
    let mut meta = Value::clone(&referencing::meta::DRAFT7);
    if let Some(root) = meta.as_object_mut() {
        root.shift_remove("$id");
    }
    if let Some(properties) = meta.get_mut("properties").and_then(Value::as_object_mut) {
        properties.shift_remove("writeOnly");
        properties.insert(
            "enum".into(),
            json!({ "type": "array", "items": true, "minItems": 1, "uniqueItems": true }),
        );
    }
    meta
});

/// A schema is checked against its meta-schema with no format asserted.
static DRAFT7_META_VALIDATOR: LazyLock<Validator> = LazyLock::new(|| {
    draft7::options()
        .should_validate_formats(false)
        .build(&DRAFT7_META)
        .expect("the draft-07 meta-schema compiles")
});

static DRAFT2020_META_VALIDATOR: LazyLock<Validator> = LazyLock::new(|| {
    draft202012::options()
        .should_validate_formats(false)
        .build(&referencing::meta::DRAFT202012)
        .expect("the 2020-12 meta-schema compiles")
});

/// The name that also stands for the dialect's own meta-schema.
const ANY_DRAFT: &str = "http://json-schema.org/schema";

/// Whether `$schema` names the dialect's meta-schema: by its id, with or
/// without the closing `#`, or by the name every dialect answers to.
fn names_meta(name: &str, meta: &Value) -> bool {
    let own = meta.get("$id").and_then(Value::as_str).map(bare);
    bare(name) == ANY_DRAFT || own == Some(bare(name))
}

/// The properties a meta-schema lists, in its order.
fn listed(meta: &Value) -> Vec<String> {
    meta.get("properties")
        .and_then(Value::as_object)
        .map(|properties| properties.keys().cloned().collect())
        .unwrap_or_default()
}

/// The order the validator checks a draft-07 schema's keywords in.
static DRAFT7_ORDER: LazyLock<Vec<String>> = LazyLock::new(|| listed(&DRAFT7_META));

/// The order the validator checks a 2020-12 schema's keywords in: each
/// vocabulary's, in the order the meta-schema's `allOf` names them, then
/// the meta-schema's own.
static DRAFT2020_ORDER: LazyLock<Vec<String>> = LazyLock::new(|| {
    let root: &Value = &referencing::meta::DRAFT202012;
    let base = root
        .get("$id")
        .and_then(Value::as_str)
        .and_then(|id| uri::from_str(id).ok())
        .expect("the 2020-12 meta-schema has an id");
    let resolver = SPECIFICATIONS.resolver(base);
    let mut order: Vec<String> = root
        .get("allOf")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|part| part.get("$ref").and_then(Value::as_str))
        .flat_map(|reference| {
            let vocabulary = resolver
                .lookup(reference)
                .expect("the 2020-12 vocabularies resolve");
            listed(vocabulary.contents())
        })
        .collect();
    order.extend(listed(root));
    order
});

/// What a level of a schema holds: keywords, names of schemas, items of a
/// list of schemas, or a value no keyword is checked in.
#[derive(Clone, Copy)]
enum Level {
    Schema,
    Names,
    List,
    Value,
}

/// What the value of a schema's keyword holds.
fn level_below(keyword: &str, value: Option<&Value>) -> Level {
    match keyword {
        "properties" | "patternProperties" | "definitions" | "$defs" | "dependencies"
        | "dependentSchemas" => Level::Names,
        "allOf" | "anyOf" | "oneOf" | "prefixItems" => Level::List,
        "items" if value.is_some_and(Value::is_array) => Level::List,
        "items"
        | "additionalItems"
        | "additionalProperties"
        | "contains"
        | "propertyNames"
        | "if"
        | "then"
        | "else"
        | "not"
        | "unevaluatedItems"
        | "unevaluatedProperties"
        | "contentSchema" => Level::Schema,
        _ => Level::Value,
    }
}

/// The level a value under a map of schemas or a list is at.
fn level_of(value: Option<&Value>) -> Level {
    if value.is_some_and(|v| v.is_object() || v.is_boolean()) {
        Level::Schema
    } else {
        Level::Value
    }
}

/// Every `$ref` of a schema and its subschemas, in the order they are
/// written.
fn references<'a>(node: &'a Value, level: Level, out: &mut Vec<&'a str>) {
    match (level, node) {
        (Level::Schema, Value::Object(map)) => {
            for (keyword, value) in map {
                match (keyword.as_str(), value) {
                    ("$ref", Value::String(reference)) => out.push(reference),
                    _ => references(value, level_below(keyword, Some(value)), out),
                }
            }
        }
        (Level::Names, Value::Object(map)) => {
            for value in map.values() {
                references(value, level_of(Some(value)), out);
            }
        }
        (Level::List, Value::Array(items)) => {
            for item in items {
                references(item, Level::Schema, out);
            }
        }
        _ => {}
    }
}

/// Whether any object in a value passes a test.
fn holds(value: &Value, test: &dyn Fn(&Map<String, Value>) -> bool) -> bool {
    match value {
        Value::Object(map) => test(map) || map.values().any(|v| holds(v, test)),
        Value::Array(items) => items.iter().any(|v| holds(v, test)),
        _ => false,
    }
}

/// An id or a reference without its closing `#`.
fn bare(id: &str) -> &str {
    id.strip_suffix("#/").or(id.strip_suffix('#')).unwrap_or(id)
}

/// Whether the validator resolves a reference: the schema itself, a pointer
/// into it, an anchor or an id it declares, or a meta-schema.
fn resolves(reference: &str, document: &Value, published: &Value) -> bool {
    let text = |map: &Map<String, Value>, key: &str| {
        map.get(key).and_then(Value::as_str).map(String::from)
    };
    match reference.strip_prefix('#') {
        Some("") => true,
        Some(pointer) if pointer.starts_with('/') => document.pointer(pointer).is_some(),
        Some(anchor) => holds(document, &|map| {
            text(map, "$anchor").as_deref() == Some(anchor)
                || text(map, "$dynamicAnchor").as_deref() == Some(anchor)
                || text(map, "$id").as_deref() == Some(reference)
        }),
        None => {
            names_meta(reference, published)
                || holds(document, &|map| {
                    text(map, "$id").is_some_and(|id| bare(&id) == bare(reference))
                })
        }
    }
}

/// Where a meta-schema problem sorts, level by level down to the schema it
/// is in: at a schema, the place of the keyword in the validator's order;
/// in a map of schemas, the place of the name in the map; in a list, the
/// index.
fn meta_place(order: &[String], document: &Value, error: &ValidationError) -> Vec<usize> {
    let mut place = Vec::new();
    let mut level = Level::Schema;
    let mut value = Some(document);
    for segment in error.instance_path().iter() {
        let name = match segment {
            LocationSegment::Property(name) => name.into_owned(),
            LocationSegment::Index(i) => i.to_string(),
        };
        let child = value.and_then(|v| match v {
            Value::Object(map) => map.get(&name),
            Value::Array(items) => name.parse::<usize>().ok().and_then(|i| items.get(i)),
            _ => None,
        });
        level = match level {
            Level::Schema => {
                place.push(order.iter().position(|k| *k == name).unwrap_or(usize::MAX));
                level_below(&name, child)
            }
            Level::Names => {
                let held = value.and_then(Value::as_object);
                place.push(
                    held.and_then(|m| m.keys().position(|k| *k == name))
                        .unwrap_or(usize::MAX),
                );
                level_of(child)
            }
            Level::List => {
                place.push(name.parse().unwrap_or(usize::MAX));
                Level::Schema
            }
            Level::Value => break,
        };
        value = child;
    }
    place
}

/// Problems in the order the validator meets them: at each level the
/// keywords in their order, the problems inside one keyword in the order
/// they were found, and a schema's own problems where they were found
/// among them.
fn arranged<T>(items: Vec<(Vec<usize>, T)>, depth: usize) -> Vec<T> {
    let mut out = Vec::new();
    let mut deeper = Vec::new();
    for (place, item) in items {
        if place.len() > depth {
            deeper.push((place, item));
        } else {
            out.extend(arranged_deeper(std::mem::take(&mut deeper), depth));
            out.push(item);
        }
    }
    out.extend(arranged_deeper(deeper, depth));
    out
}

/// Problems below one level, grouped by their place at it, each group
/// arranged one level down.
fn arranged_deeper<T>(mut items: Vec<(Vec<usize>, T)>, depth: usize) -> Vec<T> {
    if items.is_empty() {
        return Vec::new();
    }
    items.sort_by_key(|(place, _)| place[depth]);
    let mut out = Vec::new();
    let mut group: Vec<(Vec<usize>, T)> = Vec::new();
    for (place, item) in items {
        if group
            .last()
            .is_some_and(|(last, _)| last[depth] != place[depth])
        {
            out.extend(arranged(std::mem::take(&mut group), depth + 1));
        }
        group.push((place, item));
    }
    out.extend(arranged(group, depth + 1));
    out
}

fn compile(schema: &Map<String, Value>) -> Result<Validator, String> {
    let document = Value::Object(schema.clone());
    let (meta, order, published): (&Validator, &[String], &Value) = if is_2020(schema) {
        (
            &DRAFT2020_META_VALIDATOR,
            &DRAFT2020_ORDER,
            &referencing::meta::DRAFT202012,
        )
    } else {
        (
            &DRAFT7_META_VALIDATOR,
            &DRAFT7_ORDER,
            &referencing::meta::DRAFT7,
        )
    };
    match schema.get("$schema") {
        None => {}
        Some(Value::String(name)) if name.is_empty() || names_meta(name, published) => {}
        Some(Value::String(name)) => return Err(format!("no schema with key or ref \"{name}\"")),
        Some(_) => return Err("$schema must be a string".into()),
    }
    let errors: Vec<ValidationError> = meta.iter_errors(&document).collect();
    let placed = flattened(&errors)
        .into_iter()
        .filter(|e| {
            !matches!(e.kind(), ValidationErrorKind::UniqueItems) || duplicate_of(e).is_some()
        })
        .map(|e| (meta_place(order, &document, e), e))
        .collect();
    let invalid: Vec<String> = arranged(placed, 0)
        .iter()
        .map(|e| format!("data{} {}", pointer_words(e), words(e)))
        .collect();
    if !invalid.is_empty() {
        return Err(format!("schema is invalid: {}", invalid.join(", ")));
    }
    let mut written = Vec::new();
    references(&document, Level::Schema, &mut written);
    if let Some(reference) = written
        .into_iter()
        .find(|reference| !resolves(reference, &document, published))
    {
        let base = schema.get("$id").and_then(Value::as_str).map_or("", bare);
        return Err(format!(
            "can't resolve reference {reference} from id {base}#"
        ));
    }
    let options = if is_2020(schema) {
        draft202012::options()
    } else {
        draft7::options()
    };
    let mut document = document;
    if schema.get("$schema").and_then(Value::as_str) == Some("") {
        document
            .as_object_mut()
            .map(|map| map.shift_remove("$schema"));
    }
    options
        .should_validate_formats(true)
        .with_keyword("multipleOf", multiple_of)
        .build(&document)
        .map_err(|e| e.to_string())
}

/// Why a schema cannot be used, or none: one that does not compile.
pub fn schema_error(schema: &Map<String, Value>) -> Option<String> {
    compile(schema).err()
}

/// What a value breaks in a schema, in words, or none when it matches. At
/// most five problems are named.
pub fn schema_problem(schema: &Map<String, Value>, value: &Value, what: &str) -> Option<String> {
    let validator = match compile(schema) {
        Ok(validator) => validator,
        Err(e) => return Some(e),
    };
    let errors: Vec<ValidationError> = validator.iter_errors(value).collect();
    let mut all = flattened(&errors);
    if all.is_empty() {
        return None;
    }
    let first_at = |error: &ValidationError| {
        all.iter()
            .position(|e| e.instance_path() == error.instance_path())
            .unwrap_or_default()
    };
    let ranked: Vec<(usize, usize)> = all.iter().map(|e| (first_at(e), keyword_rank(e))).collect();
    let mut order: Vec<usize> = (0..all.len()).collect();
    order.sort_by_key(|&i| ranked[i]);
    all = order.into_iter().map(|i| all[i]).collect();
    let named: Vec<String> = all
        .iter()
        .take(5)
        .map(|error| {
            let field = dotted(error);
            let at = if field.is_empty() {
                what.to_string()
            } else {
                format!("the field \"{field}\" of {what}")
            };
            let extra = match error.kind() {
                ValidationErrorKind::AdditionalProperties { unexpected } => {
                    format!(" ({})", unexpected.first().cloned().unwrap_or_default())
                }
                ValidationErrorKind::Enum { options } => format!(" ({options})"),
                _ => String::new(),
            };
            format!("{at} {}{extra}", words(error))
        })
        .collect();
    Some(named.join("; "))
}
