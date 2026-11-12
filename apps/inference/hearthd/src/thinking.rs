//! How a model's chat template steers its thinking, found as the runtime
//! finds it: by rendering the template with `enable_thinking` on and off,
//! and with each `reasoning_effort` word. A request's thinking level
//! becomes what the template takes: its switch for `none`, its own word
//! for a level it was trained at, else a budget of thinking tokens.

use anyhow::Context as _;
use minijinja::{context, Environment, Error, ErrorKind, Value};
use serde_json::{json, Map};

use crate::model_settings::{ModelSettings, PromptConfig};

/// The levels, least first.
const LEVELS: [&str; 5] = ["none", "low", "medium", "high", "max"];

/// The thinking tokens a level allows on a model whose template takes no
/// level of its own; `max` allows any number.
const BUDGETS: [(&str, i32); 3] = [("low", 256), ("medium", 1024), ("high", 4096)];

/// The `reasoning_effort` words of each level above `none`: a request may
/// name the level by any of them, and the first the template takes stands
/// for it. OpenAI's `minimal` is low and its `xhigh` is max.
const WORDS: [(&str, &[&str]); 4] = [
    ("low", &["low", "minimal"]),
    ("medium", &["medium"]),
    ("high", &["high"]),
    ("max", &["max", "xhigh"]),
];

/// What a chat template does with the runtime's thinking values.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Thinking {
    /// It renders otherwise with `enable_thinking` false.
    pub switch: bool,
    /// The `reasoning_effort` word of each level it renders otherwise than
    /// every lower level, where it renders two levels otherwise.
    pub efforts: Vec<&'static str>,
    /// The word it renders when a request names none.
    pub effort: Option<&'static str>,
}

impl Thinking {
    /// Renders the template on one message as the runtime does, with
    /// `enable_thinking` true unless it says otherwise; a template that
    /// does not render so is refused.
    pub fn of(template: &str) -> Result<Thinking, Error> {
        let source = without_generation_tags(template);
        let mut env = Environment::new();
        env.set_unknown_method_callback(minijinja_contrib::pycompat::unknown_method_callback);
        env.add_function(
            "raise_exception",
            |message: String| -> Result<Value, Error> {
                Err(Error::new(ErrorKind::InvalidOperation, message))
            },
        );
        env.add_function("strftime_now", |_format: String| "2026-01-01".to_owned());
        let template = env.template_from_str(&source)?;
        // A word left out stays undefined, which a template's default fills.
        let render = |thinking: bool, effort: Option<&str>| {
            let base = context! {
                messages => [context! { role => "user", content => "Hello" }],
                add_generation_prompt => true,
                bos_token => "",
                eos_token => "",
                enable_thinking => thinking,
            };
            match effort {
                Some(effort) => {
                    template.render(context! { ..base, ..context! { reasoning_effort => effort } })
                }
                None => template.render(base),
            }
        };
        let on = render(true, None)?;
        let switch = render(false, None).is_ok_and(|off| off != on);
        // Each level's first word the template renders, least first; a
        // level that renders as a lower one does is that level.
        let mut rendered: Vec<(&'static str, String)> = Vec::new();
        for (_, words) in WORDS {
            let first = words
                .iter()
                .find_map(|word| render(true, Some(word)).ok().map(|text| (*word, text)));
            if let Some((word, text)) =
                first.filter(|(_, text)| rendered.iter().all(|(_, lower)| lower != text))
            {
                rendered.push((word, text));
            }
        }
        if rendered.len() < 2 {
            return Ok(Thinking {
                switch,
                ..Thinking::default()
            });
        }
        Ok(Thinking {
            switch,
            effort: rendered
                .iter()
                .find(|(_, text)| *text == on)
                .map(|(word, _)| *word),
            efforts: rendered.into_iter().map(|(word, _)| word).collect(),
        })
    }

    /// What the chat template a model runs under `prompt` does: the one the
    /// prompt settings set, else `own`, the one its file holds. A template
    /// that does not render steers nothing.
    pub fn running(own: &Thinking, prompt: &PromptConfig) -> Thinking {
        prompt
            .chat_template
            .as_deref()
            .filter(|template| !template.is_empty())
            .map_or_else(
                || own.clone(),
                |template| Thinking::of(template).unwrap_or_default(),
            )
    }

    /// The word of `level` the template takes.
    fn word(&self, level: &str) -> Option<&'static str> {
        WORDS
            .iter()
            .find(|(named, _)| *named == level)
            .and_then(|(_, words)| words.iter().find(|word| self.efforts.contains(word)))
            .copied()
    }
}

/// The template without the tags of its `generation` blocks, which mark
/// the assistant's tokens for Hugging Face's renderer and render nothing.
fn without_generation_tags(template: &str) -> String {
    let mut out = String::with_capacity(template.len());
    let mut rest = template;
    while let Some(start) = rest.find("{%") {
        let Some(length) = rest[start..].find("%}") else {
            break;
        };
        let end = start + length + 2;
        let word = rest[start + 2..start + length]
            .trim_matches(|c: char| c == '-' || c == '+' || c.is_whitespace());
        out.push_str(&rest[..start]);
        if word != "generation" && word != "endgeneration" {
            out.push_str(&rest[start..end]);
        }
        rest = &rest[end..];
    }
    out.push_str(rest);
    out
}

/// The levels a model thinks at, least first: none for a model that does
/// not think. `budgets` says whether its runtime takes a budget of
/// thinking tokens.
pub fn levels(thinks: bool, thinking: &Thinking, budgets: bool) -> Vec<&'static str> {
    if !thinks {
        return Vec::new();
    }
    LEVELS
        .into_iter()
        .filter(|level| match *level {
            "none" => thinking.switch,
            _ if !thinking.efforts.is_empty() => thinking.word(level).is_some(),
            "max" => true,
            _ => budgets,
        })
        .collect()
}

/// The level a request's `reasoning_effort` word names.
pub fn level_of(word: &str) -> Option<&'static str> {
    if word == "none" {
        return Some("none");
    }
    WORDS
        .iter()
        .find(|(_, words)| words.contains(&word))
        .map(|(level, _)| *level)
}

/// The level of `levels` that a request naming `wanted` runs at: that
/// level, else the nearest, the higher of two as near.
pub fn nearest(levels: &[&'static str], wanted: &str) -> Option<&'static str> {
    let rank = |level: &str| LEVELS.iter().position(|named| *named == level);
    let wanted = rank(wanted)?;
    levels.iter().copied().min_by_key(|level| {
        let at = rank(level).unwrap_or_default();
        (at.abs_diff(wanted), std::cmp::Reverse(at))
    })
}

/// The level a request that names none runs at under the model's prompt
/// settings; none where those settings name a budget no level has.
pub fn default_level(
    levels: &[&'static str],
    thinking: &Thinking,
    prompt: &PromptConfig,
) -> Option<&'static str> {
    if levels.is_empty() {
        return None;
    }
    if prompt.enable_thinking == Some(false) && levels.contains(&"none") {
        return Some("none");
    }
    let level = if thinking.efforts.is_empty() {
        match prompt.reasoning_budget {
            None | Some(-1) => "max",
            Some(budget) => BUDGETS
                .iter()
                .find(|(_, tokens)| *tokens == budget)
                .map(|(level, _)| *level)?,
        }
    } else {
        prompt
            .chat_template_kwargs
            .as_ref()
            .and_then(|kwargs| kwargs.get("reasoning_effort"))
            .and_then(serde_json::Value::as_str)
            .or(thinking.effort)
            .and_then(level_of)?
    };
    levels.contains(&level).then_some(level)
}

/// Sets a chat request's thinking at `level`, one of the model's levels:
/// `none` turns the template's thinking off, and any other turns it on
/// with the template's word for the level, else with the level's budget.
/// A word or a budget the request states itself stays.
pub fn apply(
    level: &str,
    thinking: &Thinking,
    settings: &mut ModelSettings,
    request: &mut Map<String, serde_json::Value>,
) -> anyhow::Result<()> {
    if level == "none" {
        settings.prompt.enable_thinking = Some(false);
        return Ok(());
    }
    if thinking.switch {
        settings.prompt.enable_thinking = Some(true);
    }
    if let Some(word) = thinking.word(level) {
        request
            .entry("chat_template_kwargs")
            .or_insert_with(|| json!({}))
            .as_object_mut()
            .context("chat_template_kwargs must be an object")?
            .entry("reasoning_effort")
            .or_insert(json!(word));
    } else if !request.contains_key("thinking_budget_tokens") {
        let budget = BUDGETS
            .iter()
            .find(|(named, _)| *named == level)
            .map_or(-1, |(_, tokens)| *tokens);
        request
            .entry("reasoning_budget_tokens")
            .or_insert(json!(budget));
    }
    Ok(())
}
