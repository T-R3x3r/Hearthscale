//! Compaction: keeping a long agent turn inside the model's context window
//! (`docs/mvp/06-agent-harness.md` §7).
//!
//! Compaction is expensive **twice over** — it costs a full inference to write
//! the summary (one model is loaded, so there is no cheap auxiliary to delegate
//! to) *and* it rewrites the middle of the prompt, forcing a complete
//! re-prefill on the next turn. Compacting eagerly to stay tidy is therefore
//! strictly worse than not compacting: it trades a cache hit for two expensive
//! operations. Everything here follows from that — measure precisely, fire
//! late, and try the free mechanism before the expensive one.

use serde_json::{json, Value};

/// Crude bytes-per-token ratio, used only for the messages appended since the
/// last response. The engine's own count anchors everything before that
/// ([`Window`]), so this never compounds across a conversation.
const BYTES_PER_TOKEN: usize = 4;

/// Room reserved for the summary's own output, on top of the reply budget. A
/// starting point to tune against real runs, not a derived truth.
const SUMMARY_RESERVE_TOKENS: u32 = 4_096;

/// How much of the recent exchange survives verbatim when compaction fires on
/// its own. Budgeted in tokens rather than messages: one `read_file` result
/// and twenty short turns are both "the last few messages" and only one of
/// them fits.
const KEEP_TAIL_TOKENS: u32 = 8_000;

/// The tail kept when compaction was **asked for** — `/compact`, or a recovery
/// after the engine rejected the prompt.
///
/// Far smaller, because both cases mean something the automatic path does not.
/// A user typing `/compact` is saying the recent exchange is the least
/// valuable thing they have: they are changing topic and want the window back.
/// A recovery is undoing a prompt that already did not fit. Reusing the
/// generous automatic tail here made `/compact` answer "there is not enough
/// here to compact" on a 13,000-token conversation — technically true of the
/// budget, useless as a reply to someone who just asked for space.
const ASKED_KEEP_TAIL_TOKENS: u32 = 1_500;

/// What one tool result is cut to when pruning. Enough to keep the shape of a
/// result the model has already read, far less than the original.
const PRUNED_TOOL_BYTES: usize = 2 * 1024;

/// The model's window, and how much of it the current prompt occupies.
///
/// The measurement is **anchor plus delta**, which a local harness can do and
/// a cloud one cannot: `usage.prompt_tokens` on every response is the loaded
/// engine's own count of the prompt just sent, produced by the very tokenizer
/// that will serve the next call. Estimation then covers only what has been
/// appended since — one assistant turn and its tool results — so its error
/// stays small and bounded.
#[derive(Debug, Clone)]
pub struct Window {
    context_length: u32,
    /// The reply budget, so compaction never leaves too little room to answer.
    max_tokens: u32,
    /// The engine's count for the prompt as it stood at `anchored_through`.
    anchor: Option<u32>,
    /// How many messages that count covered.
    anchored_through: usize,
}

impl Window {
    pub fn new(context_length: u32, max_tokens: u32) -> Self {
        Self { context_length, max_tokens, anchor: None, anchored_through: 0 }
    }

    /// Record the engine's own prompt count for a request of `message_count`
    /// messages. Called after every response.
    pub fn record(&mut self, prompt_tokens: u32, message_count: usize) {
        self.anchor = Some(prompt_tokens);
        self.anchored_through = message_count;
    }

    /// Tokens the prompt occupies now.
    pub fn used(&self, messages: &[Value]) -> u32 {
        match self.anchor {
            // Anchored: trust the engine for what it measured, estimate only
            // what has been appended since.
            Some(anchor) => {
                anchor + estimate(&messages[self.anchored_through.min(messages.len())..])
            }
            // The first call of a turn has nothing measured yet. This is the
            // one place the number can be badly wrong, and why the loop keeps
            // a reactive path as well as this proactive one.
            None => estimate(messages),
        }
    }

    /// Headroom that must stay free: enough to write the summary *and* to
    /// answer afterwards. Firing at 100% leaves room for neither.
    ///
    /// ⚠️ **Capped at half the window.** On a small-context model the reserve
    /// would otherwise exceed the window outright, making `is_full` true for
    /// the empty prompt — compaction would fire forever and never help. Half a
    /// window is a poor reserve, but it is a bounded one.
    pub fn reserve(&self) -> u32 {
        (self.max_tokens + SUMMARY_RESERVE_TOKENS).min(self.context_length / 2)
    }

    /// Whether the prompt has grown past the point where compaction can still
    /// be performed safely.
    pub fn is_full(&self, messages: &[Value]) -> bool {
        self.used(messages) + self.reserve() > self.context_length
    }

    /// Space the prompt may occupy once the reserve is set aside.
    pub fn available(&self) -> u32 {
        self.context_length.saturating_sub(self.reserve())
    }

    /// Invalidate the anchor: the prompt was rewritten, so the engine's count
    /// no longer describes it.
    pub fn forget_anchor(&mut self) {
        self.anchor = None;
        self.anchored_through = 0;
    }
}

/// Rough token count for a slice of messages.
fn estimate(messages: &[Value]) -> u32 {
    let bytes: usize = messages
        .iter()
        .map(|message| serde_json::to_string(message).map(|text| text.len()).unwrap_or(0))
        .sum();
    (bytes / BYTES_PER_TOKEN) as u32
}

/// Cut every tool result down to [`PRUNED_TOOL_BYTES`], oldest first, stopping
/// as soon as the prompt fits.
///
/// **This is the mechanism to try first**, and often the only one needed: it
/// costs no inference, no re-summarisation, and tool output is where the
/// window actually goes — a `search_files` result is bulky and almost entirely
/// spent once the model has read it. Returns how many results were cut.
pub fn prune_tool_results(messages: &mut [Value], window: &Window) -> usize {
    let mut pruned = 0;
    for index in 0..messages.len() {
        if !window.is_full(messages) {
            break;
        }
        let Some(content) = messages[index].get("content").and_then(Value::as_str) else {
            continue;
        };
        if messages[index].get("role").and_then(Value::as_str) != Some("tool")
            || content.len() <= PRUNED_TOOL_BYTES
        {
            continue;
        }
        let cut = super::tools::clamp(
            content,
            PRUNED_TOOL_BYTES,
            "\n… [earlier tool result trimmed to make room; call the tool again if you need it]",
        );
        messages[index]["content"] = json!(cut);
        pruned += 1;
    }
    pruned
}

/// Which messages a compaction would fold, as indices into the loop's vec.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Selection {
    /// First message to fold. Everything below it is protected.
    pub from: usize,
    /// One past the last message to fold; the tail begins here.
    pub to: usize,
}

/// Choose what to fold: keep the generated system prompt and a token-budgeted
/// tail, and fold everything between them.
///
/// ⚠️ **The fold must start at index 1, not after the first user turn.** An
/// earlier version protected the first user turn, on the reasoning that its
/// exact wording is what the task depends on. That was wrong twice over, and
/// both faults were invisible from inside this function:
///
/// - the browser records a compaction as a single watermark, which can only
///   express a prefix. A fold starting later still persisted as "everything up
///   to `to`", so the protected message was dropped from the next turn anyway —
///   protected in the prompt that wrote the summary, and gone from every prompt
///   afterwards;
/// - a previous summary arrives from the browser as a system message at index
///   1, *before* the first user turn, so protecting that head also excluded the
///   summary from the fold. The next compaction never saw it, and every round
///   summarised the middle afresh instead of updating what came before.
///
/// The objective is carried by the summary's own `## Objective` section and by
/// the update instruction that preserves still-true detail, which is what the
/// prior art relies on too.
///
/// `None` when there is nothing worth folding.
pub fn select(messages: &[Value], keep_tail_tokens: u32) -> Option<Selection> {
    // Everything after the generated system message is foldable, so the fold
    // is always a **prefix** of the conversation. That is the whole reason the
    // browser can record it as one watermark (§7.6): a fold that started later
    // would need a range to describe, and a watermark would silently swallow
    // the messages before it.
    //
    // It also puts a previous compaction's summary — which arrives from the
    // browser as a system message at index 1 — inside the folded range, which
    // is what makes the next compaction an *update* of it rather than a
    // summary of a summary.
    let from = 1;

    let mut total = 0;
    let mut to = messages.len();
    for index in (from..messages.len()).rev() {
        let next = total + estimate(&messages[index..=index]);
        if next > keep_tail_tokens {
            break;
        }
        total = next;
        to = index;
    }

    // Folding one message into a summary of it is not a saving.
    (to > from + 1).then_some(Selection { from, to })
}

/// How much of the tail to keep verbatim, for this window. `asked` marks a
/// compaction the user or the engine demanded rather than one the loop chose.
///
/// ⚠️ **It has to scale with the window, not be a constant.** A fixed 8,000
/// tokens is larger than the whole usable space on a small-context model, so
/// compaction would fold the middle, still not fit, and compact again on the
/// next iteration — burning an inference each time and never converging. Half
/// the available space guarantees the folded prompt has somewhere to land.
pub fn keep_tail_tokens(window: &Window, asked: bool) -> u32 {
    let ceiling = if asked { ASKED_KEEP_TAIL_TOKENS } else { KEEP_TAIL_TOKENS };
    ceiling.min(window.available() / 2)
}

/// Render the messages being folded as a transcript for the summariser.
pub fn transcript(messages: &[Value]) -> String {
    let mut out = String::new();
    for message in messages {
        let role = message.get("role").and_then(Value::as_str).unwrap_or("");
        let content = message.get("content").and_then(Value::as_str).unwrap_or("");
        let line = match role {
            "user" => format!("[User]: {content}"),
            "assistant" => {
                let calls: Vec<String> = message
                    .get("tool_calls")
                    .and_then(Value::as_array)
                    .map(|calls| {
                        calls
                            .iter()
                            .filter_map(|call| call["function"]["name"].as_str())
                            .map(str::to_owned)
                            .collect()
                    })
                    .unwrap_or_default();
                let mut line = format!("[Assistant]: {content}");
                if !calls.is_empty() {
                    line.push_str(&format!("\n[Called]: {}", calls.join(", ")));
                }
                line
            }
            "tool" => format!(
                "[Tool result]: {}",
                super::tools::clamp(content, PRUNED_TOOL_BYTES, " … [trimmed]")
            ),
            // An earlier summary, folded back in for the iterative update.
            "system" => format!("[Earlier summary]: {content}"),
            _ => continue,
        };
        if !line.trim().is_empty() {
            out.push_str(&line);
            out.push_str("\n\n");
        }
    }
    out
}

/// The instruction that produces a summary, or updates the previous one.
///
/// The template is fixed so the output is predictable enough to update in
/// place, and the model is told to preserve exact paths, symbols, commands and
/// error strings — those are what it cannot reconstruct and precisely what it
/// will need.
pub fn summary_prompt(transcript: &str, previous: Option<&str>) -> String {
    let opening = match previous {
        Some(previous) => format!(
            "Update the summary below using the conversation that follows. Preserve what is \
             still true, drop what is now stale, and merge in what is new.\n\n\
             <previous-summary>\n{previous}\n</previous-summary>"
        ),
        None => "Write a summary of the conversation below.".to_owned(),
    };

    format!(
        "{opening}\n\n\
         Output exactly this Markdown structure, keeping every heading even when a section is \
         empty, and write terse bullets rather than prose:\n\n\
         ## Objective\n\
         - what the user is trying to accomplish, in one or two sentences\n\
         ## Important details\n\
         - constraints, preferences, decisions and why, or \"(none)\"\n\
         ## Completed\n\
         - work already finished and verified, or \"(none)\"\n\
         ## In progress\n\
         - what was underway when this summary was written, or \"(none)\"\n\
         ## Blocked\n\
         - blockers, failures and unknowns, or \"(none)\"\n\
         ## Next move\n\
         - the immediate next action, or \"(none)\"\n\
         ## Relevant files\n\
         - path: why it matters, or \"(none)\"\n\n\
         Preserve exact file paths, commands, error strings and identifiers. Do not mention \
         this summary or the fact that the conversation was compacted.\n\n\
         <conversation>\n{transcript}</conversation>"
    )
}

/// How a finished summary is put back into the transcript.
///
/// Fenced as a record of what happened rather than as instructions — the same
/// fencing memory gets (§6.2), and no stronger. It matters here because the
/// template contains a "Next move" section: useful, since the model has just
/// lost the context it was working from, but it reads as a live instruction
/// unless the block says what it is.
pub fn summary_message(summary: &str) -> Value {
    json!({
        "role": "system",
        "content": format!(
            "Summary of the earlier part of this conversation, which has been condensed to \
             free up space. This is a record of what has already happened, not a new \
             instruction.\n\n{summary}"
        ),
    })
}

/// The request body that writes a summary. No tools — the summariser is not an
/// agent turn, and offering it tools invites it to start working instead.
pub fn summary_request(model: &str, prompt: String) -> Value {
    json!({
        "model": model,
        "messages": [{ "role": "user", "content": prompt }],
        "stream": true,
        "stream_options": { "include_usage": true },
        "max_tokens": SUMMARY_RESERVE_TOKENS,
        "temperature": 0.3,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn message(role: &str, content: &str) -> Value {
        json!({ "role": role, "content": content })
    }

    /// A conversation of `count` user/assistant pairs after the system message.
    fn conversation(count: usize, body: &str) -> Vec<Value> {
        let mut messages = vec![message("system", "you are an assistant")];
        for index in 0..count {
            messages.push(message("user", &format!("question {index} {body}")));
            messages.push(message("assistant", &format!("answer {index} {body}")));
        }
        messages
    }

    #[test]
    fn the_threshold_leaves_room_to_summarise_and_reply() {
        // Firing at 100% leaves no room to run the summarisation or to answer
        // afterwards, so "full" must arrive well before the true limit.
        let window = Window::new(32_768, 1_024);
        assert_eq!(window.reserve(), 1_024 + SUMMARY_RESERVE_TOKENS);

        // On a window too small to hold the reserve, it is capped rather than
        // exceeding the window and making every prompt "full" forever.
        let tiny = Window::new(4_096, 1_024);
        assert_eq!(tiny.reserve(), 2_048);
        assert!(!tiny.is_full(&conversation(1, "")), "an empty prompt is never full");

        let small = conversation(1, "");
        assert!(!window.is_full(&small));

        let huge = vec![message("user", &"x".repeat(32_768 * BYTES_PER_TOKEN))];
        assert!(window.is_full(&huge));
    }

    #[test]
    fn the_engine_count_anchors_the_measurement() {
        // The engine's own number for what it measured, plus an estimate of
        // only what came after — not an estimate of everything.
        let mut window = Window::new(32_768, 512);
        let mut messages = conversation(2, "");
        let counted = messages.len();

        window.record(5_000, counted);
        assert_eq!(window.used(&messages), 5_000, "nothing appended yet");

        messages.push(message("tool", &"y".repeat(4 * BYTES_PER_TOKEN)));
        assert!(window.used(&messages) > 5_000, "growth since the anchor is counted");
        assert!(window.used(&messages) < 5_100, "and only the growth");
    }

    #[test]
    fn pruning_cuts_tool_results_oldest_first_and_stops_when_it_fits() {
        // The free mechanism. It must stop as soon as the prompt fits, rather
        // than flattening every result it can find.
        let window = Window::new(8_192, 256);
        let mut messages = vec![message("system", "prompt"), message("user", "go")];
        for _ in 0..6 {
            messages.push(message("tool", &"z".repeat(4_000)));
        }
        assert!(window.is_full(&messages));

        let pruned = prune_tool_results(&mut messages, &window);
        assert!(pruned > 0, "something must have been cut");
        assert!(!window.is_full(&messages), "and it must have been enough");
        assert!(pruned < 6, "it must stop once the prompt fits rather than flattening everything");
        // The cut says so, or the model treats a truncated result as complete.
        let cut = messages
            .iter()
            .find(|m| m["role"] == "tool" && m["content"].as_str().unwrap().len() < 4_000)
            .expect("a tool result was cut");
        assert!(cut["content"].as_str().unwrap().contains("trimmed"));
    }

    #[test]
    fn pruning_leaves_user_and_assistant_messages_alone() {
        let window = Window::new(1_024, 128);
        let mut messages = vec![
            message("system", "prompt"),
            message("user", &"a".repeat(8_000)),
            message("assistant", &"b".repeat(8_000)),
        ];
        let before = messages.clone();
        prune_tool_results(&mut messages, &window);
        assert_eq!(messages, before, "only tool output is safe to trim silently");
    }

    #[test]
    fn selection_protects_the_head_and_a_budgeted_tail() {
        let messages = conversation(40, &"word ".repeat(50));
        let selected = select(&messages, 2_000).expect("a long conversation is foldable");

        // Only the generated system message is kept at the head, so the fold
        // is a prefix — which is the shape the browser can persist (§7.6).
        assert_eq!(selected.from, 1, "the fold must start right after the system prompt");
        assert!(selected.to < messages.len(), "a tail is kept");

        // The tail is budgeted by tokens, not by message count.
        let tail = estimate(&messages[selected.to..]);
        assert!(tail <= 2_000, "tail is {tail} tokens");
        assert!(tail > 1_000, "and the budget is actually used: {tail}");
    }

    #[test]
    fn asking_for_compaction_keeps_a_much_smaller_tail() {
        // Found on real hardware: with the automatic tail, `/compact` on a
        // 13,000-token conversation folded nothing and answered "there is not
        // enough here to compact" — true of the budget, useless as a reply to
        // someone who just asked for their window back.
        let window = Window::new(32_768, 1_024);
        assert!(keep_tail_tokens(&window, true) < keep_tail_tokens(&window, false));

        let messages = conversation(6, &"word ".repeat(300));
        assert!(
            select(&messages, keep_tail_tokens(&window, false)).is_none(),
            "the automatic tail swallows a conversation this size"
        );
        assert!(
            select(&messages, keep_tail_tokens(&window, true)).is_some(),
            "and asking for it must still free space"
        );
    }

    #[test]
    fn a_short_conversation_is_not_worth_folding() {
        assert!(select(&conversation(1, ""), ASKED_KEEP_TAIL_TOKENS).is_none());
        assert!(select(&conversation(3, ""), ASKED_KEEP_TAIL_TOKENS).is_none());
    }

    #[test]
    fn an_earlier_summary_is_folded_back_in_rather_than_protected() {
        // What makes repeated compaction an update rather than a summary of a
        // summary. The earlier version of this test sliced `messages[1..to]`
        // by hand rather than the range `select` returns, so it passed while
        // the caller — which uses `selection.from..selection.to` — never saw
        // the summary at all. Assert on the real range.
        let mut messages = vec![message("system", "prompt"), message("system", "earlier summary")];
        messages.extend(conversation(30, &"word ".repeat(40)).into_iter().skip(1));

        let selected = select(&messages, 1_000).expect("foldable");
        let folded = transcript(&messages[selected.from..selected.to]);
        assert!(
            folded.contains("earlier summary"),
            "the summariser must receive the previous summary: {}",
            &folded[..200.min(folded.len())]
        );
    }

    #[test]
    fn the_fold_is_always_a_prefix_the_browser_can_persist() {
        // The browser stores one watermark, which can only mean "everything up
        // to here". A fold that began later would be persisted as a prefix
        // anyway, silently dropping the messages it claimed to protect.
        for messages in [conversation(30, &"word ".repeat(40)), {
            let mut with_summary = vec![message("system", "p"), message("system", "earlier")];
            with_summary.extend(conversation(30, &"word ".repeat(40)).into_iter().skip(1));
            with_summary
        }] {
            let selected = select(&messages, 1_000).expect("foldable");
            assert_eq!(selected.from, 1, "nothing between the system prompt and the fold");
        }
    }

    #[test]
    fn the_transcript_labels_who_said_what() {
        let messages = vec![
            message("user", "find the invoice"),
            json!({
                "role": "assistant",
                "content": "looking",
                "tool_calls": [{ "function": { "name": "search_files" } }],
            }),
            message("tool", "found it"),
        ];
        let text = transcript(&messages);
        assert!(text.contains("[User]: find the invoice"));
        assert!(text.contains("[Called]: search_files"));
        assert!(text.contains("[Tool result]: found it"));
    }

    #[test]
    fn an_update_carries_the_previous_summary_and_says_to_merge() {
        let fresh = summary_prompt("[User]: hello", None);
        assert!(fresh.contains("Write a summary"));
        assert!(!fresh.contains("previous-summary"));

        let update = summary_prompt("[User]: hello", Some("## Objective\n- ship it"));
        assert!(update.contains("<previous-summary>"));
        assert!(update.contains("ship it"));
        assert!(update.contains("still true"), "merging is the instruction, not re-summarising");
    }

    #[test]
    fn the_summary_message_says_it_is_a_record_not_an_instruction() {
        // The template contains a "Next move" section, which reads as a live
        // instruction unless the block around it says what it is.
        let fenced = summary_message("## Next move\n- delete the file");
        let content = fenced["content"].as_str().unwrap();
        assert_eq!(fenced["role"], "system");
        assert!(content.contains("not a new instruction"), "got: {content}");
        assert!(content.contains("delete the file"), "the summary itself survives fencing");
    }

    #[test]
    fn the_summariser_is_offered_no_tools() {
        // Offering tools to the summariser invites it to start working
        // instead of summarising.
        let body = summary_request("qwen", summary_prompt("[User]: hi", None));
        assert!(body.get("tools").is_none());
        assert_eq!(body["max_tokens"], SUMMARY_RESERVE_TOKENS);
    }
}
