//! The model's view of a branch: the leaf path as chat messages, with each
//! turn's block after the message that started the turn, as the turn's
//! `turn.started` entry keeps it, so a later request sends every earlier
//! message unchanged; every tool result placed after
//! the message that proposed its call in the model's call order, and
//! adjacent messages of one role merged, because some chat templates
//! refuse two in a row. A picture, the person's or one a tool answered,
//! reaches a vision card as pixels on the newest two user turns and as its
//! description before that; the pictures of tool results follow the
//! results of their message as one message of their own. A card that
//! cannot see reads the description in place of every picture, fenced as
//! untrusted with a nonce of its own, or a one-line placeholder that says
//! why there is none. The files a person named reach the model as one
//! block of root handles and paths to open with the read tool, a skill
//! named for the turn as the root to read its SKILL.md from, and the items
//! mentioned from apps as one fenced block of names, apps and addresses.
//! The context a view pushed reaches the model fenced as untrusted text
//! from its app. A call whose arguments are no JSON object, such as one
//! cut at the length limit, goes back with an empty object, because a
//! runtime that renders its template refuses the whole request over it;
//! its result says what was wrong with the arguments. Every tool result
//! reaches the model fenced as untrusted text from its tool. The replies of the
//! turn a request continues carry their reasoning, as the chat templates
//! keep it for the turn they render; an earlier turn's is left out. A
//! result a tool gives the third time in one turn says that calling it
//! again will not change it. A reply that answered a reminder, of an
//! announced step or of figures no program worked out, follows the message
//! that carried it, reminder and all. A reply that reached its length limit
//! inside its reasoning, and that its turn continues, is followed by a
//! message that asks to go on.

use std::collections::{HashMap, HashSet};
use std::hash::{DefaultHasher, Hash, Hasher};

use ports::contract::harness::{ChatContent, ChatContentPart, ChatMessage, ChatRole, SkillRow};
use ports::contract::session::{
    AgentPart, AgentStop, Content, DescriptionFailure, Entry, EntryBody, MentionItem, Retry,
    RetryReason, SessionRoot, ToolCall, UserPart,
};
use ports::policy::Target;
use ports::sessions::SessionState;
use toolkit::kinds::is_image;

use crate::projection::structured_text;
use crate::roots::resolve_in;
use crate::skills::skill_handle;
use crate::turn::COLLECTING;
use toolkit::fence::fenced;

/// How many of the newest user turns a vision card gets pixels for.
const PIXEL_TURNS: usize = 2;

/// A call as the model reads it back: its arguments when they are a JSON
/// object, else an empty object.
fn read_back(call: &ToolCall) -> ToolCall {
    let object = matches!(
        serde_json::from_str::<serde_json::Value>(&call.arguments),
        Ok(serde_json::Value::Object(_))
    );
    ToolCall {
        arguments: if object {
            call.arguments.clone()
        } else {
            "{}".into()
        },
        ..call.clone()
    }
}

/// What a model read in place of a picture: the vision model's words, or
/// the reason there are none.
pub struct Described {
    pub model: Option<String>,
    pub text: Option<String>,
    pub reason: Option<DescriptionFailure>,
}

/// The newest description of each picture a session holds.
pub fn descriptions_of(state: &SessionState) -> HashMap<String, Described> {
    state
        .descriptions
        .iter()
        .filter_map(|(asset, &at)| match &state.entries.get(at)?.body {
            EntryBody::AssetDescribed {
                model,
                text,
                reason,
                ..
            } => Some((
                asset.clone(),
                Described {
                    model: model.clone(),
                    text: text.clone(),
                    reason: *reason,
                },
            )),
            _ => None,
        })
        .collect()
}

/// The entries of a branch whose pictures a vision card gets as pixels:
/// those of its newest `PIXEL_TURNS` user turns. Every other picture goes
/// as its description.
pub fn pixel_entries(path: &[Entry]) -> HashSet<String> {
    let user_turns = path
        .iter()
        .filter(|e| matches!(e.body, EntryBody::UserMessage { .. }))
        .count();
    let mut out = HashSet::new();
    let mut seen = 0;
    for entry in path {
        if matches!(entry.body, EntryBody::UserMessage { .. }) {
            seen += 1;
        }
        if seen + PIXEL_TURNS > user_turns {
            out.insert(entry.id.clone());
        }
    }
    out
}

/// The text parts of a reply, joined.
pub fn reply_text(parts: &[AgentPart]) -> String {
    parts
        .iter()
        .filter_map(|p| match p {
            AgentPart::Text { text, .. } => Some(text.as_str()),
            AgentPart::Reasoning { .. } => None,
        })
        .collect()
}

/// The texts of messages, each message's text parts apart.
pub(crate) fn words_of(messages: &[ChatMessage]) -> Vec<&str> {
    messages
        .iter()
        .flat_map(|m| match &m.content {
            ChatContent::Text(text) => vec![text.as_str()],
            ChatContent::Parts(parts) => parts
                .iter()
                .filter_map(|p| match p {
                    ChatContentPart::Text { text } | ChatContentPart::Untrusted { text, .. } => {
                        Some(text.as_str())
                    }
                    ChatContentPart::Image { .. } => None,
                })
                .collect(),
        })
        .collect()
}

/// The words a picture becomes for a model that does not get its pixels.
fn described_words(name: &str, described: Option<&Described>) -> String {
    if let Some(Described {
        text: Some(text),
        model,
        ..
    }) = described
    {
        let by = model
            .as_deref()
            .map(|model| format!(" by {model}"))
            .unwrap_or_default();
        return format!(
            "[picture \"{name}\", described{by}]\n{}",
            fenced(&format!("picture {name}"), text)
        );
    }
    let reason = match described.and_then(|d| d.reason) {
        Some(DescriptionFailure::OverBudget) => "it did not fit the window",
        Some(DescriptionFailure::VisionModelAbsent) => "this computer has no vision model",
        Some(DescriptionFailure::EngineFailed) => "the vision model failed",
        None => "it has not been described",
    };
    format!("[picture \"{name}\": no description, {reason}]")
}

/// A result as the model reads it: its text, with its structured object
/// written out and cut when no text carries it, and its pictures as pixels
/// when `pixels` holds, else as their descriptions.
fn result_words(
    content: &[Content],
    structured: Option<&ports::contract::session::Structured>,
    pixels: bool,
    descriptions: &HashMap<String, Described>,
) -> (String, Vec<ChatContentPart>) {
    let mut pictures = Vec::new();
    let mut lines: Vec<String> = content
        .iter()
        .map(|part| match part {
            Content::Text { text } => text.clone(),
            Content::Asset {
                asset,
                media_type,
                name,
            } => {
                if !is_image(media_type) {
                    return match name {
                        Some(name) => format!("[asset {asset} ({media_type}, {name})]"),
                        None => format!("[asset {asset} ({media_type})]"),
                    };
                }
                let name = name.as_deref().unwrap_or(asset);
                if !pixels {
                    return described_words(name, descriptions.get(asset));
                }
                pictures.push(ChatContentPart::Image {
                    asset: asset.clone(),
                    media_type: media_type.clone(),
                });
                format!("[picture \"{name}\", shown after the results]")
            }
            Content::ResourceLink { uri, name } => match name {
                Some(name) => format!("[link {uri} {name}]"),
                None => format!("[link {uri}]"),
            },
        })
        .collect();
    if let Some(structured) = structured
        && !content.iter().any(|p| matches!(p, Content::Text { .. }))
    {
        lines.push(structured_text(structured));
    }
    (lines.join("\n"), pictures)
}

pub struct ViewOptions<'a> {
    /// Whether the card reads image parts.
    pub vision: bool,
    pub descriptions: &'a HashMap<String, Described>,
    /// The fold's summary, sent first as derived and untrusted text, or
    /// none while nothing is folded.
    pub summary: Option<&'a str>,
    /// The roots the session reaches, which the named files resolve in.
    pub roots: &'a [SessionRoot],
    /// The skills the session's agent carries.
    pub skills: &'a [SkillRow],
    /// The turn blocks the session's turns keep, by the message each
    /// follows.
    pub blocks: &'a HashMap<String, String>,
    /// The turn the request continues, whose replies carry their reasoning.
    pub turn: Option<&'a str>,
}

/// Whether a named path is a folder of its root.
fn is_folder(root: &str, path: &str, roots: &[SessionRoot]) -> bool {
    match resolve_in(roots, root, path) {
        Target::Inside { path, .. } => std::fs::metadata(path).is_ok_and(|m| m.is_dir()),
        _ => false,
    }
}

/// One mentioned item as the model reads it: its name, its title and
/// media type when the app gave them, its app and its address.
fn mention_line(app: &str, item: &MentionItem) -> String {
    let title = item
        .title
        .as_ref()
        .map(|t| format!(" \"{t}\""))
        .unwrap_or_default();
    let kind = item
        .mime_type
        .as_ref()
        .map(|t| format!(" ({t})"))
        .unwrap_or_default();
    format!(
        "- {}{title}{kind}, from the app {app}: {}",
        item.name, item.uri
    )
}

/// The words a message's named files, skills and mentioned items become:
/// one block for the files, one line per skill, then one fenced block for
/// the items. Empty when it names none.
fn named_words(parts: &[UserPart], roots: &[SessionRoot], skills: &[SkillRow]) -> String {
    let mut lines: Vec<String> = Vec::new();
    let files: Vec<(&str, &str)> = parts
        .iter()
        .filter_map(|p| match p {
            UserPart::File { root, path } => Some((root.as_str(), path.as_str())),
            _ => None,
        })
        .collect();
    if !files.is_empty() {
        lines.push("Attached files, to open with the read tool:".into());
        for (root, path) in files {
            let shown = if path.is_empty() { "." } else { path };
            let folder = if is_folder(root, path, roots) {
                " (a folder)"
            } else {
                ""
            };
            lines.push(format!("- root {root}, path {shown}{folder}"));
        }
    }
    for part in parts {
        let UserPart::Skill { name } = part else {
            continue;
        };
        lines.push(match skills.iter().find(|s| &s.name == name) {
            Some(skill) => format!(
                "Use the skill {name}: read root {}, path SKILL.md first.",
                skill_handle(&skill.path)
            ),
            None => format!("The person named the skill {name}, which you no longer carry."),
        });
    }
    let mentions: Vec<String> = parts
        .iter()
        .filter_map(|p| match p {
            UserPart::Mention { app, item } => Some(mention_line(app, item)),
            _ => None,
        })
        .collect();
    if !mentions.is_empty() {
        lines
            .push("Items the person mentioned, each to reach through the tools of its app:".into());
        lines.push(fenced("mentions", &mentions.join("\n")));
    }
    lines.join("\n")
}

/// A context chip a message carries, as the model reads it: fenced as text
/// from the app whose view pushed it, a picture as a picture or its
/// description, any other file as an attachment to read.
fn context_parts(
    app: &str,
    title: Option<&str>,
    content: &Content,
    pixels: bool,
    descriptions: &HashMap<String, Described>,
) -> Vec<ChatContentPart> {
    let source = format!("app:{app}");
    let label = title.map(|t| format!("{t}:\n")).unwrap_or_default();
    let text = |text: String| ChatContentPart::Text { text };
    match content {
        Content::Text { text: words } => vec![text(fenced(&source, &format!("{label}{words}")))],
        Content::ResourceLink { uri, name } => {
            let link = match name {
                Some(name) => format!("[link {uri} {name}]"),
                None => format!("[link {uri}]"),
            };
            vec![text(fenced(&source, &format!("{label}{link}")))]
        }
        Content::Asset {
            asset,
            media_type,
            name,
        } => {
            let name = name.as_deref().unwrap_or(asset);
            if !is_image(media_type) {
                return vec![text(format!(
                    "[attachment \"{name}\" ({media_type}) from the {app} app, asset {asset}: read it with read {{ root: \"asset\", path: \"{asset}\" }}]"
                ))];
            }
            if !pixels {
                return vec![text(described_words(name, descriptions.get(asset)))];
            }
            vec![
                text(format!("[picture \"{name}\" from the {app} app]")),
                ChatContentPart::Image {
                    asset: asset.clone(),
                    media_type: media_type.clone(),
                },
            ]
        }
    }
}

/// Text parts joined by newlines; a run of text only is one string.
fn compact(parts: Vec<ChatContentPart>) -> ChatContent {
    let mut out: Vec<ChatContentPart> = Vec::new();
    for part in parts {
        if let (ChatContentPart::Text { text }, Some(ChatContentPart::Text { text: last })) =
            (&part, out.last_mut())
        {
            last.push('\n');
            last.push_str(text);
            continue;
        }
        out.push(part);
    }
    if out
        .iter()
        .all(|p| matches!(p, ChatContentPart::Text { .. }))
    {
        return ChatContent::Text(
            out.into_iter()
                .map(|p| match p {
                    ChatContentPart::Text { text } => text,
                    ChatContentPart::Image { .. } | ChatContentPart::Untrusted { .. } => {
                        String::new()
                    }
                })
                .collect::<Vec<_>>()
                .join("\n"),
        );
    }
    ChatContent::Parts(out)
}

/// More text on the end of a message, whatever shape its content has.
pub(crate) fn appended(content: ChatContent, text: &str, gap: &str) -> ChatContent {
    match content {
        ChatContent::Text(words) => ChatContent::Text(format!("{words}{gap}{text}")),
        ChatContent::Parts(mut parts) => {
            match parts.last_mut() {
                Some(ChatContentPart::Text { text: last }) => {
                    last.push_str(gap);
                    last.push_str(text);
                }
                _ => parts.push(ChatContentPart::Text { text: text.into() }),
            }
            ChatContent::Parts(parts)
        }
    }
}

fn message(role: ChatRole, content: ChatContent) -> ChatMessage {
    ChatMessage {
        role,
        content,
        tool_calls: None,
        tool_call_id: None,
        reasoning: None,
    }
}

/// The reminder after a reply that announced a step and made no call.
const ANNOUNCED: &str = "Your last reply was set aside: it announced a next step or wrote out a call, but made no tool call, so nothing ran. If a step remains, make its tool call now. If the work is done, answer the person.";

/// The reminder after a reply that stated figures that nothing it was
/// given holds, with no program run in the turn.
const UNWORKED: &str = "Your last reply was set aside: it states figures, such as a sum, that no tool result holds, and no program ran in this turn. Work them out with a program, such as Python: one that reads the data from its file, filters the rows in code and prints the result, with no figure of the data typed into it. Then answer with what it printed.";

/// What follows a reply that reached its length limit inside its
/// reasoning, in the request that continues it and in every later one.
pub(crate) const CUT: &str = "Your last reply reached its length limit while you were still thinking, so it holds no answer and no tool call. Go on from where it stopped: make the next tool call, or answer the person.";

/// The turn of the newest message of a path, where that message is a reply
/// that reached its length limit inside its reasoning: its only words are
/// its reasoning, and it made no call.
pub(crate) fn cut_off(path: &[Entry]) -> Option<&str> {
    let newest = path.iter().rev().find(|e| {
        matches!(
            &e.body,
            EntryBody::UserMessage { .. }
                | EntryBody::AgentMessage { .. }
                | EntryBody::AppEntry {
                    context: Some(_),
                    ..
                }
        )
    })?;
    match &newest.body {
        EntryBody::AgentMessage {
            parts,
            tool_calls: None,
            stop: AgentStop::Length,
            turn,
            ..
        } if !parts.is_empty()
            && parts.iter().all(|p| {
                matches!(
                    p,
                    AgentPart::Text {
                        reasoning: Some(_),
                        ..
                    }
                )
            }) =>
        {
            Some(turn)
        }
        _ => None,
    }
}

/// The words a result carries the third time and after that a tool gives
/// it in one turn.
const REPEATED: &str =
    "This tool gave this same result 3 times in this turn: calling it again will not change it.";

/// The messages a branch sends, oldest first. Entries with no model-facing
/// role, and replies that carried nothing, are left out. `pending_block` is
/// the block of a turn that has not started, for a look at the next request.
pub fn messages_of(path: &[Entry], pending_block: &str, options: &ViewOptions) -> Vec<ChatMessage> {
    let mut messages: Vec<ChatMessage> = Vec::new();
    let mut newest_user: Option<usize> = None;
    let mut results = HashMap::new();
    let mut given: HashMap<(&str, &str, u64), usize> = HashMap::new();
    for entry in path {
        if let EntryBody::ToolResult { call_id, .. } = &entry.body {
            results.insert(call_id.as_str(), entry);
        }
    }
    let pixelled = if options.vision {
        pixel_entries(path)
    } else {
        HashSet::new()
    };
    if let Some(summary) = options.summary {
        messages.push(message(
            ChatRole::User,
            ChatContent::Text(format!(
                "Earlier messages of this conversation were summarised to fit the window:\n{}",
                fenced("summary of earlier messages", summary)
            )),
        ));
    }
    for (at, entry) in path.iter().enumerate() {
        match &entry.body {
            EntryBody::UserMessage { parts, .. } => {
                let pixels = pixelled.contains(&entry.id);
                let mut chat: Vec<ChatContentPart> = Vec::new();
                for part in parts {
                    match part {
                        UserPart::Mention { .. }
                        | UserPart::File { .. }
                        | UserPart::Skill { .. } => {}
                        UserPart::Context {
                            app,
                            title,
                            content,
                        } => chat.extend(context_parts(
                            app,
                            title.as_deref(),
                            content,
                            pixels,
                            options.descriptions,
                        )),
                        UserPart::Text { text } => {
                            chat.push(ChatContentPart::Text { text: text.clone() })
                        }
                        UserPart::Asset {
                            asset,
                            name,
                            media_type,
                        } => {
                            if is_image(media_type) && pixels {
                                chat.push(ChatContentPart::Image {
                                    asset: asset.clone(),
                                    media_type: media_type.clone(),
                                });
                            } else if is_image(media_type) {
                                chat.push(ChatContentPart::Text {
                                    text: described_words(name, options.descriptions.get(asset)),
                                });
                            } else {
                                chat.push(ChatContentPart::Text {
                                    text: format!(
                                        "[attachment \"{name}\" ({media_type}), asset {asset}: read it with read {{ root: \"asset\", path: \"{asset}\" }}]"
                                    ),
                                });
                            }
                        }
                    }
                }
                let named = named_words(parts, options.roots, options.skills);
                if !named.is_empty() {
                    chat.push(ChatContentPart::Text { text: named });
                }
                messages.push(message(ChatRole::User, compact(chat)));
                newest_user = Some(messages.len() - 1);
                if let Some(block) = options.blocks.get(&entry.id) {
                    append_block(messages.last_mut().expect("just pushed"), block);
                }
            }
            EntryBody::AppEntry {
                app,
                context: Some(context),
                ..
            } => messages.push(message(
                ChatRole::User,
                ChatContent::Text(fenced(&format!("app:{app}"), context)),
            )),
            EntryBody::AgentMessage {
                parts,
                tool_calls,
                turn,
                retries,
                ..
            } => {
                if cut_off(&path[..at]) == Some(turn.as_str()) {
                    messages.push(message(ChatRole::User, ChatContent::Text(CUT.into())));
                }
                remind(&mut messages, retries.as_deref().unwrap_or_default());
                let text = reply_text(parts);
                let calls = tool_calls.as_deref().unwrap_or_default();
                if text.is_empty() && calls.is_empty() {
                    continue;
                }
                let reasoning: String = parts
                    .iter()
                    .filter_map(|p| match p {
                        AgentPart::Reasoning { text } => Some(text.as_str()),
                        AgentPart::Text { .. } => None,
                    })
                    .collect();
                messages.push(ChatMessage {
                    role: ChatRole::Assistant,
                    content: ChatContent::Text(text),
                    tool_calls: (!calls.is_empty()).then(|| calls.iter().map(read_back).collect()),
                    tool_call_id: None,
                    reasoning: (options.turn == Some(turn.as_str()) && !reasoning.is_empty())
                        .then_some(reasoning),
                });
                let pixels = pixelled.contains(&entry.id);
                let mut pictures = Vec::new();
                for call in calls {
                    let read = results.get(call.id.as_str()).and_then(|r| match &r.body {
                        EntryBody::ToolResult {
                            content,
                            structured,
                            ..
                        } => Some(result_words(
                            content,
                            structured.as_ref(),
                            pixels,
                            options.descriptions,
                        )),
                        _ => None,
                    });
                    let content = match read {
                        Some((text, shown)) => {
                            pictures.extend(shown);
                            let text = if text.is_empty() {
                                "(no output)".to_string()
                            } else {
                                fenced(&format!("tool {}", call.name), &text)
                            };
                            let mut hasher = DefaultHasher::new();
                            text.hash(&mut hasher);
                            let times = given
                                .entry((turn.as_str(), call.name.as_str(), hasher.finish()))
                                .or_default();
                            *times += 1;
                            if *times >= 3 && !COLLECTING.contains(&call.name.as_str()) {
                                format!("{text}\n\n{REPEATED}")
                            } else {
                                text
                            }
                        }
                        None => {
                            "This call has no result: the turn was interrupted before it finished."
                                .to_string()
                        }
                    };
                    messages.push(ChatMessage {
                        role: ChatRole::Tool,
                        content: ChatContent::Text(content),
                        tool_calls: None,
                        tool_call_id: Some(call.id.clone()),
                        reasoning: None,
                    });
                }
                // A tool message carries text only, so the pictures the
                // calls answered follow them in a message of their own.
                if !pictures.is_empty() {
                    let mut parts = vec![ChatContentPart::Text {
                        text: "The pictures the tool results above answered:".into(),
                    }];
                    parts.extend(pictures);
                    messages.push(message(ChatRole::User, ChatContent::Parts(parts)));
                }
            }
            _ => {}
        }
    }
    if let Some(at) = newest_user
        && !pending_block.is_empty()
    {
        append_block(&mut messages[at], pending_block);
    }
    if options.turn.is_some() && cut_off(path) == options.turn {
        messages.push(message(ChatRole::User, ChatContent::Text(CUT.into())));
    }
    merged(messages)
}

/// The reminders of the replies set aside before a reply, in the order
/// they were sent, on the end of the newest tool result or message of the
/// person: every request from the one after a reply was set aside on
/// carries them there.
pub(crate) fn remind(messages: &mut [ChatMessage], retries: &[Retry]) {
    let Some(last) = messages
        .iter_mut()
        .rev()
        .find(|m| matches!(m.role, ChatRole::Tool | ChatRole::User))
    else {
        return;
    };
    for reminder in retries.iter().filter_map(|r| match r.reason {
        RetryReason::Announced => Some(ANNOUNCED),
        RetryReason::Figures => Some(UNWORKED),
        RetryReason::Empty | RetryReason::Transient | RetryReason::Overflow => None,
    }) {
        let content = std::mem::replace(&mut last.content, ChatContent::Text(String::new()));
        last.content = appended(content, reminder, "\n\n");
    }
}

/// A turn block after the words of the message it belongs to.
fn append_block(message: &mut ChatMessage, block: &str) {
    let content = std::mem::replace(&mut message.content, ChatContent::Text(String::new()));
    message.content = appended(content, block, "");
}

/// Adjacent messages of one role become one, their words and their
/// reasoning each joined by a blank line.
fn merged(messages: Vec<ChatMessage>) -> Vec<ChatMessage> {
    let mut out: Vec<ChatMessage> = Vec::new();
    for message in messages {
        if let Some(last) = out.last_mut()
            && last.role == message.role
            && last.role != ChatRole::Tool
            && last.tool_calls.is_none()
            && message.tool_calls.is_none()
        {
            let head = std::mem::replace(&mut last.content, ChatContent::Text(String::new()));
            last.content = match message.content {
                ChatContent::Text(text) => appended(head, &text, "\n\n"),
                ChatContent::Parts(parts) => {
                    let mut all = match head {
                        ChatContent::Text(text) => vec![ChatContentPart::Text { text }],
                        ChatContent::Parts(parts) => parts,
                    };
                    all.extend(parts);
                    ChatContent::Parts(all)
                }
            };
            last.reasoning = match (last.reasoning.take(), message.reasoning) {
                (Some(head), Some(tail)) => Some(format!("{head}\n\n{tail}")),
                (head, tail) => head.or(tail),
            };
            continue;
        }
        out.push(message);
    }
    out
}
