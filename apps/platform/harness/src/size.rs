//! The size class of the model a turn runs on. A model with fewer
//! parameters than `small.json` names is small: its prefix lists fewer
//! tools, describes them in short and indexes skills in short. A card that
//! states no count is shown the normal prefix. The class follows the card,
//! so it changes only with the model.

use std::sync::{Arc, LazyLock};

use ports::models::Card;
use serde::Deserialize;
use serde_json::{Value, json};
use toolkit::js;
use toolkit::schema_text::{arguments_of, sample_arguments};

use crate::tools::{Executor, Tool};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Small {
    pub params_below: u64,
    /// The core tools a small model reaches through tool_call, each named
    /// in the prefix in one line instead of in the tool list.
    pub deferred_tools: Vec<String>,
    pub skill_chars: usize,
    pub skill_tokens: u64,
}

pub static SMALL: LazyLock<Small> = LazyLock::new(|| {
    serde_json::from_str(include_str!("small.json")).expect("the size class parses")
});

pub fn is_small(card: &Card) -> bool {
    card.params
        .is_some_and(|params| params < SMALL.params_below)
}

/// Whether a small model reaches the tool through tool_call.
pub fn deferred(tool: &Tool) -> bool {
    matches!(tool.executor, Executor::Core(_))
        && SMALL.deferred_tools.iter().any(|n| n == tool.name())
}

/// The first sentence of a description.
fn sentence_of(text: &str) -> &str {
    let text = js::trim(text);
    text.char_indices()
        .find(|(i, c)| {
            matches!(c, '.' | '!' | '?')
                && text[i + c.len_utf8()..]
                    .chars()
                    .next()
                    .is_none_or(char::is_whitespace)
        })
        .map_or(text, |(i, c)| &text[..i + c.len_utf8()])
}

/// The deferred tools as the prefix names them: how tool_call runs one,
/// then one line each with its name, its brief or the first sentence of
/// its description, and its arguments in words. Empty with none.
pub fn deferred_words(tools: &[&Arc<Tool>]) -> String {
    let Some(first) = tools.first() else {
        return String::new();
    };
    let example = json!({
        "calls": [{
            "name": first.name(),
            "arguments": Value::Object(sample_arguments(Some(&first.definition.parameters))),
        }]
    });
    let mut lines = vec![format!(
        "More of your tools, which tool_call runs by name, such as {}:",
        js::stringify(&example)
    )];
    lines.extend(tools.iter().map(|t| {
        let words = t
            .brief
            .as_deref()
            .unwrap_or_else(|| sentence_of(&t.definition.description));
        format!(
            "- {}: {words} It takes {}.",
            t.name(),
            arguments_of(Some(&t.definition.parameters))
        )
    }));
    lines.join("\n")
}
