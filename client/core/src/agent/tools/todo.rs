//! `todo` — the agent's visible scratchpad. Cheap and disproportionately
//! effective on weaker models: a visible plan is what stops an 8B model losing
//! the thread on step three. The whole list is rewritten each time — a weak
//! model can rewrite a list; it cannot reliably diff one.

use futures_util::future::BoxFuture;
use serde_json::{json, Value};

use super::super::policy::Tier;
use super::{str_arg, Tool, ToolContext};

pub struct Todo;

impl Tool for Todo {
    fn name(&self) -> &str {
        "todo"
    }

    fn description(&self) -> &str {
        "Replace your working plan with a new markdown checklist; the user watches progress \
         through it. Write each item as `- [ ]` not started, `- [~]` in progress, or `- [x]` \
         done. Call this at the start of any multi-step task, and again the moment an item \
         changes state, the final one included — the whole list every time, with at most \
         one `- [~]`. Finishing the work without a last call that marks everything `- [x]` \
         leaves the user looking at a plan that says the job is unfinished."
    }

    fn parameters(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "plan": {
                    "type": "string",
                    "description": "the full checklist as markdown: - [ ] not started, - [~] in progress, - [x] done",
                },
            },
            "required": ["plan"],
        })
    }

    fn tier(&self) -> Option<Tier> {
        None
    }

    fn title(&self, _args: &Value) -> String {
        "Updating the plan".to_owned()
    }

    fn detail(&self, args: &Value) -> Option<String> {
        args.get("plan").and_then(Value::as_str).map(str::to_owned)
    }

    fn run<'a>(
        &'a self,
        _ctx: &'a ToolContext,
        args: &'a Value,
    ) -> BoxFuture<'a, Result<String, String>> {
        Box::pin(async move {
            let plan = str_arg(args, "plan")?;
            Ok(response_for(plan))
        })
    }
}

/// What to say back, given the plan just submitted.
///
/// ⚠️ **The last item is the one that never got ticked**, and this is why.
/// The reminder that rides other tools' results deliberately skips `todo`, so
/// after the final step the last thing the model reads is *this* string — and
/// a generic "call todo again when the step is done" says nothing to a model
/// whose remaining step is "tell the user", because doing that step *is*
/// writing the answer. Plans ended `3 of 4` for weeks on that alone.
///
/// So the answer depends on the plan: with one item left, say plainly that the
/// turn is not over until it is ticked; with none left, release it to answer.
fn response_for(plan: &str) -> String {
    let (done, total) = tally(plan);
    if total == 0 {
        return "Plan updated.".to_owned();
    }
    if done == total {
        return "Plan complete — every item is [x]. Write your answer now.".to_owned();
    }
    if done + 1 == total {
        return "Plan updated. That is the last item: do it, then call todo once more with it \
                marked [x] — including when the item is telling the user what you found, which \
                you mark done before you write the answer. A plan that ends one step short is \
                what the user is left looking at."
            .to_owned();
    }
    "Plan updated. Call todo again as soon as this step is done — mark it [x] and the next \
     one [~]."
        .to_owned()
}

/// `(completed, total)` over the checklist's items. Anything bracketed that is
/// not `x` counts as outstanding, so `[ ]` and `[~]` both mean "not yet".
fn tally(plan: &str) -> (usize, usize) {
    let mut done = 0;
    let mut total = 0;
    for line in plan.lines() {
        let trimmed = line.trim_start();
        let Some(rest) = trimmed.strip_prefix("- ").or_else(|| trimmed.strip_prefix("* ")) else {
            continue;
        };
        let rest = rest.trim_start();
        let Some(marker) = rest.strip_prefix('[').and_then(|r| r.chars().next()) else {
            continue;
        };
        total += 1;
        if marker == 'x' || marker == 'X' {
            done += 1;
        }
    }
    (done, total)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_plan_with_one_item_left_is_told_not_to_stop_there() {
        let plan = "- [x] read the notes\n- [x] write the file\n- [~] tell the user";
        assert_eq!(tally(plan), (2, 3));
        let response = response_for(plan);
        assert!(response.contains("last item"), "{response}");
        // The failure this exists for: the final step is the answer itself.
        assert!(response.contains("telling the user"), "{response}");
    }

    #[test]
    fn a_finished_plan_releases_the_model_to_answer() {
        let response = response_for("- [x] one\n- [x] two");
        assert!(response.contains("Write your answer now"), "{response}");
    }

    #[test]
    fn a_plan_in_the_middle_gets_the_ordinary_reminder() {
        let response = response_for("- [x] one\n- [~] two\n- [ ] three\n- [ ] four");
        assert!(response.contains("as soon as this step is done"), "{response}");
    }

    #[test]
    fn prose_around_the_checklist_is_not_counted() {
        assert_eq!(tally("Here is the plan:\n- [x] one\n\nnotes about it\n- [ ] two"), (1, 2));
    }
}
