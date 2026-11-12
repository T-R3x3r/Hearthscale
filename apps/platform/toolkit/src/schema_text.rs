//! A tool's schemas as the model reads them. A declaration is the whole
//! definition: the description, each input property with its own
//! description and limits, and the type of the structured result, written
//! as TypeScript-like text a model can pass to `tool_call`.

use serde_json::{Map, Value};

use crate::js;

type Schema = Map<String, Value>;

fn is_identifier(name: &str) -> bool {
    let mut chars = name.chars();
    chars
        .next()
        .is_some_and(|c| c.is_ascii_alphabetic() || c == '_' || c == '$')
        && chars.all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '$')
}

fn key_of(name: &str) -> String {
    if is_identifier(name) {
        name.to_string()
    } else {
        js::stringify(&Value::String(name.to_string()))
    }
}

fn schemas(value: &Value) -> Vec<&Schema> {
    value
        .as_array()
        .map(|items| items.iter().filter_map(Value::as_object).collect())
        .unwrap_or_default()
}

/// A schema's type on one line: `string[]`, `{ hits: string[] }`,
/// `"a" | "b"`.
pub fn type_of(schema: &Schema) -> String {
    if let Some(Value::Array(values)) = schema.get("enum") {
        let joined = values
            .iter()
            .map(js::stringify)
            .collect::<Vec<_>>()
            .join(" | ");
        return if joined.is_empty() {
            "never".into()
        } else {
            joined
        };
    }
    if let Some(value) = schema.get("const") {
        return js::stringify(value);
    }
    for key in ["anyOf", "oneOf"] {
        if let Some(options @ Value::Array(_)) = schema.get(key) {
            return schemas(options)
                .into_iter()
                .map(type_of)
                .collect::<Vec<_>>()
                .join(" | ");
        }
    }
    if let Some(all @ Value::Array(_)) = schema.get("allOf") {
        return schemas(all)
            .into_iter()
            .map(type_of)
            .collect::<Vec<_>>()
            .join(" & ");
    }
    if let Some(Value::Array(types)) = schema.get("type") {
        return types
            .iter()
            .map(|t| {
                let mut one = schema.clone();
                one.insert("type".into(), t.clone());
                type_of(&one)
            })
            .collect::<Vec<_>>()
            .join(" | ");
    }
    let kind = match schema.get("type") {
        Some(Value::String(t)) => Some(t.as_str()),
        _ if schema.get("properties").is_some_and(Value::is_object) => Some("object"),
        _ => None,
    };
    match kind {
        Some("array") => {
            if let Some(items @ Value::Array(_)) = schema.get("items") {
                return format!(
                    "[{}]",
                    schemas(items)
                        .into_iter()
                        .map(type_of)
                        .collect::<Vec<_>>()
                        .join(", ")
                );
            }
            let item = schema
                .get("items")
                .and_then(Value::as_object)
                .map_or_else(|| "unknown".to_string(), type_of);
            if item.contains(['|', '&']) {
                format!("({item})[]")
            } else {
                format!("{item}[]")
            }
        }
        Some("object") => {
            let mut fields: Vec<String> = fields_of(schema)
                .into_iter()
                .map(|f| format!("{}: {}", f.key, f.kind))
                .collect();
            if let Some(Value::Object(extra)) = schema.get("additionalProperties") {
                fields.push(format!("[key: string]: {}", type_of(extra)));
            }
            if fields.is_empty() {
                "object".into()
            } else {
                format!("{{ {} }}", fields.join("; "))
            }
        }
        Some(t @ ("string" | "number" | "integer" | "boolean" | "null")) => t.into(),
        _ => "unknown".into(),
    }
}

struct Field {
    key: String,
    kind: String,
    note: String,
}

/// An object schema's properties: each key, marked `?` when optional, its
/// type, and its description with its limits.
fn fields_of(schema: &Schema) -> Vec<Field> {
    let empty = Map::new();
    let properties = schema
        .get("properties")
        .and_then(Value::as_object)
        .unwrap_or(&empty);
    let required: Vec<&Value> = schema
        .get("required")
        .and_then(Value::as_array)
        .map(|r| r.iter().collect())
        .unwrap_or_default();
    js::ordered(properties.iter().map(|(k, v)| (k.clone(), v)))
        .into_iter()
        .filter_map(|(name, property)| {
            let property = property.as_object()?;
            let optional = if required.iter().any(|r| r.as_str() == Some(&name)) {
                ""
            } else {
                "?"
            };
            Some(Field {
                key: format!("{}{optional}", key_of(&name)),
                kind: type_of(property),
                note: note_of(property),
            })
        })
        .collect()
}

/// A property's description and limits, on one line.
fn note_of(schema: &Schema) -> String {
    let mut words: Vec<String> = Vec::new();
    if let Some(Value::String(description)) = schema.get("description") {
        let flat = description
            .split(js::is_space)
            .filter(|w| !w.is_empty())
            .collect::<Vec<_>>()
            .join(" ");
        if !flat.is_empty() {
            words.push(flat);
        }
    }
    let limits: [(&str, &str, &str); 10] = [
        ("minimum", "at least ", ""),
        ("exclusiveMinimum", "more than ", ""),
        ("maximum", "at most ", ""),
        ("exclusiveMaximum", "less than ", ""),
        ("minLength", "at least ", " characters"),
        ("maxLength", "at most ", " characters"),
        ("minItems", "at least ", " items"),
        ("maxItems", "at most ", " items"),
        ("pattern", "matches /", "/"),
        ("format", "format ", ""),
    ];
    for (key, before, after) in limits {
        if let Some(value) = schema.get(key) {
            words.push(format!("{before}{}{after}", js::string_of(value)));
        }
    }
    if let Some(value) = schema.get("default") {
        words.push(format!("default {}", js::stringify(value)));
    }
    words.join("; ")
}

/// An object schema one property to a line, each under its note; any other
/// schema its type.
pub fn block_of(schema: &Schema) -> String {
    let fields = fields_of(schema);
    if fields.is_empty()
        || schema
            .get("additionalProperties")
            .is_some_and(Value::is_object)
    {
        return type_of(schema);
    }
    let lines: Vec<String> = fields
        .iter()
        .flat_map(|f| {
            let mut lines = Vec::new();
            if !f.note.is_empty() {
                lines.push(format!("  // {}", f.note));
            }
            lines.push(format!("  {}: {};", f.key, f.kind));
            lines
        })
        .collect();
    format!("{{\n{}\n}}", lines.join("\n"))
}

/// How a model calls a tool: `name(a: string, b?: number)`; a tool known
/// only by its summary is its name.
pub fn signature_of(name: &str, parameters: Option<&Schema>) -> String {
    let Some(parameters) = parameters else {
        return name.to_string();
    };
    let params: Vec<String> = fields_of(parameters)
        .into_iter()
        .map(|f| format!("{}: {}", f.key, f.kind))
        .collect();
    format!("{name}({})", params.join(", "))
}

/// A tool's arguments in words, each name with its type and whether it is
/// optional, for a line that names a tool and writes no call.
pub fn arguments_of(parameters: Option<&Schema>) -> String {
    let fields = parameters.map(fields_of).unwrap_or_default();
    if fields.is_empty() {
        return "no arguments".into();
    }
    fields
        .iter()
        .map(|f| match f.key.strip_suffix('?') {
            Some(key) => format!("{key} ({}, optional)", f.kind),
            None => format!("{} ({})", f.key, f.kind),
        })
        .collect::<Vec<_>>()
        .join(", ")
}

/// A tool's whole definition: its description, its input one property to
/// a line, and the type of its structured result when it declares one.
pub fn declaration_of(
    name: &str,
    description: &str,
    parameters: &Schema,
    output: Option<&Schema>,
) -> String {
    let mut lines: Vec<String> = js::trim(description)
        .split('\n')
        .filter(|_| !js::trim(description).is_empty())
        .map(|line| js::trim_end(&format!("// {}", js::trim(line))).to_string())
        .collect();
    let input = if fields_of(parameters).is_empty() {
        "{}".to_string()
    } else {
        block_of(parameters)
    };
    let output = output
        .map(|o| format!(": {}", block_of(o)))
        .unwrap_or_default();
    lines.push(format!("{name}(input: {input}){output}"));
    lines.join("\n")
}

/// A value of a property's type, for a written-out example call.
fn sample_of(schema: &Schema) -> Value {
    if let Some(Value::Array(values)) = schema.get("enum")
        && let Some(first) = values.first()
    {
        return first.clone();
    }
    if let Some(value) = schema.get("const") {
        return value.clone();
    }
    let kind = match schema.get("type") {
        Some(Value::Array(types)) => types.first().and_then(Value::as_str),
        Some(Value::String(t)) => Some(t.as_str()),
        _ => None,
    };
    match kind {
        Some("string") => Value::String("…".into()),
        Some("number" | "integer") => Value::from(1),
        Some("boolean") => Value::Bool(true),
        Some("object") => Value::Object(Map::new()),
        Some("array") => Value::Array(Vec::new()),
        _ => Value::Null,
    }
}

/// A tool's required arguments, each with a value of its type, for a
/// written-out example call.
pub fn sample_arguments(parameters: Option<&Schema>) -> Map<String, Value> {
    let empty = Map::new();
    let properties = parameters
        .and_then(|p| p.get("properties"))
        .and_then(Value::as_object)
        .unwrap_or(&empty);
    let required: Vec<&str> = parameters
        .and_then(|p| p.get("required"))
        .and_then(Value::as_array)
        .map(|r| r.iter().filter_map(Value::as_str).collect())
        .unwrap_or_default();
    required
        .into_iter()
        .map(|name| {
            let schema = properties
                .get(name)
                .and_then(Value::as_object)
                .unwrap_or(&empty);
            (name.to_string(), sample_of(schema))
        })
        .collect()
}
