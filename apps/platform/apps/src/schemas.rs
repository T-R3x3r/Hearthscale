//! JSON Schema checks for the schemas a manifest declares: a tool's input
//! and output, an agent's result, the settings. Draft 2020-12 schemas,
//! which name it in `$schema`, compile as 2020-12; every other schema
//! compiles as draft-07, the dialect MCP servers write. Formats are
//! checked. A problem is worded as the TypeScript platform words it.

use jsonschema::error::{TypeKind, ValidationError, ValidationErrorKind};
use jsonschema::{Validator, draft7, draft202012};
use serde_json::{Map, Value};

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

fn type_words(kind: &TypeKind) -> String {
    match kind {
        TypeKind::Single(t) => t.to_string(),
        TypeKind::Multiple(ts) => ts
            .iter()
            .map(|t| t.to_string())
            .collect::<Vec<_>>()
            .join(","),
    }
}

/// One problem flattened into the order the words list it: a union's
/// branch problems come before the union's own.
fn flatten<'a, 'e>(error: &'a ValidationError<'e>, out: &mut Vec<&'a ValidationError<'e>>) {
    if let ValidationErrorKind::AnyOf { context } | ValidationErrorKind::OneOfNotValid { context } =
        error.kind()
    {
        for inner in context.iter().flatten() {
            flatten(inner, out);
        }
    }
    out.push(error);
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
        ValidationErrorKind::UniqueItems => "must NOT have duplicate items".into(),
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

fn compile(schema: &Map<String, Value>) -> Result<Validator, String> {
    let document = Value::Object(schema.clone());
    let meta = if is_2020(schema) {
        draft202012::meta::validator()
    } else {
        draft7::meta::validator()
    };
    let errors: Vec<ValidationError> = meta.iter_errors(&document).collect();
    let mut all = Vec::new();
    for error in &errors {
        flatten(error, &mut all);
    }
    let invalid: Vec<String> = all
        .iter()
        .map(|e| format!("data{} {}", pointer_words(e), words(e)))
        .collect();
    if !invalid.is_empty() {
        return Err(format!("schema is invalid: {}", invalid.join(", ")));
    }
    let options = if is_2020(schema) {
        draft202012::options()
    } else {
        draft7::options()
    };
    options
        .should_validate_formats(true)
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
    let mut all = Vec::new();
    for error in &errors {
        flatten(error, &mut all);
    }
    if all.is_empty() {
        return None;
    }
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
