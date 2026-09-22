//! The dashboard's state: the open page, the chosen row, the question on
//! screen, and the actions each row and page offers. The pages are the
//! Server window's own, and every action is a command's own, run off the
//! drawing loop.

use std::collections::{BTreeMap, VecDeque};
use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;
use std::time::{Duration, Instant};

use anyhow::Result;
use crossterm::event::{Event, KeyCode, KeyEvent, KeyEventKind, KeyModifiers};
use ratatui::widgets::TableState;
use serde_json::Value;
use tokio::sync::{mpsc, Notify};

use super::feed::Snapshot;
use crate::cli::access::{self, Computer};
use crate::cli::out::{self, cell, span, Span, Tone};
use crate::cli::{account, huggingface, models, requests, runtime, text};

/// As many log entries as the daemon's own buffer holds.
const LOG_ENTRIES: usize = 1000;

/// How long a sentence about what was done stays on screen.
const NOTE_FOR: Duration = Duration::from_secs(6);

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Tab {
    Overview,
    Explore,
    Models,
    Runtime,
    Access,
    Account,
}

pub const TABS: [Tab; 6] = [
    Tab::Overview,
    Tab::Explore,
    Tab::Models,
    Tab::Runtime,
    Tab::Access,
    Tab::Account,
];

impl Tab {
    pub fn title(self) -> &'static str {
        match self {
            Tab::Overview => "Overview",
            Tab::Explore => "Explore",
            Tab::Models => "My models",
            Tab::Runtime => "Runtime",
            Tab::Access => "API & access",
            Tab::Account => "Account",
        }
    }

    /// Which of the dashboard's tables the page lists its rows in.
    pub fn table(self) -> Option<usize> {
        match self {
            Tab::Explore => Some(0),
            Tab::Models => Some(1),
            Tab::Runtime => Some(2),
            Tab::Access => Some(3),
            Tab::Overview | Tab::Account => None,
        }
    }
}

/// Work that asks the daemon, run beside the drawing loop.
pub type Job = Pin<Box<dyn Future<Output = Result<Outcome>> + Send>>;

/// What an action does.
pub enum Step {
    /// Asks the person first.
    Ask(Modal),
    /// Asks the daemon, showing `busy` until it answers.
    Run { busy: String, job: Job },
    /// Changes what the dashboard shows.
    View(fn(&mut App)),
}

/// What a job ends in.
pub enum Outcome {
    /// What was done.
    Done(String),
    /// Something to know, where nothing was done.
    Said(String),
    /// A further question, built from the job's answer.
    Ask(Modal),
    /// What a search of the Hub found, for the Explore page.
    Found(Found),
}

pub struct Found {
    /// What was searched for, and among which kind of model.
    pub title: String,
    /// The kind searched among, an index into `models::TASKS`.
    kind: usize,
    pub hits: Vec<Value>,
}

pub enum Modal {
    /// One of `rows`, picked with the arrow keys.
    Pick {
        title: String,
        headings: &'static [&'static str],
        rows: Vec<Vec<Vec<Span>>>,
        at: usize,
        then: Box<dyn FnOnce(usize) -> Step + Send>,
    },
    /// Yes, or anything else for no.
    Confirm {
        title: String,
        lines: Vec<Vec<Span>>,
        then: Box<Step>,
    },
    /// A line of text. A secret shows only as dots; a search also picks
    /// the kind of model, an index into `models::TASKS`.
    Input {
        title: String,
        secret: bool,
        value: String,
        kind: Option<usize>,
        then: Box<dyn FnOnce(String, Option<usize>) -> Step + Send>,
    },
}

pub struct Action {
    pub key: char,
    pub label: &'static str,
    pub step: Step,
}

pub struct Note {
    pub text: String,
    pub tone: Tone,
    until: Instant,
}

pub struct App {
    pub tab: Tab,
    pub snapshot: Option<Snapshot>,
    pub found: Option<Found>,
    /// Whether Explore has searched since the dashboard opened.
    explored: bool,
    /// The kind of model Explore searches among, an index into
    /// `models::TASKS`.
    pub kind: usize,
    pub logs: VecDeque<Value>,
    /// How many entries the log is scrolled back from its newest.
    pub scroll: usize,
    pub tables: [TableState; 4],
    pub every_model: bool,
    pub every_build: bool,
    pub modal: Option<Modal>,
    /// Whether the Server runs inside this process.
    pub owned: bool,
    pub colour: bool,
    pub closing: bool,
    note: Option<Note>,
    busy: BTreeMap<u64, String>,
    jobs: u64,
    replies: mpsc::UnboundedSender<(u64, Result<Outcome>)>,
    refresh: Arc<Notify>,
}

fn array(value: &Value) -> &[Value] {
    value.as_array().map(Vec::as_slice).unwrap_or_default()
}

impl App {
    pub fn new(
        owned: bool,
        replies: mpsc::UnboundedSender<(u64, Result<Outcome>)>,
        refresh: Arc<Notify>,
    ) -> App {
        App {
            tab: Tab::Overview,
            snapshot: None,
            found: None,
            explored: false,
            kind: 0,
            logs: VecDeque::new(),
            scroll: 0,
            tables: Default::default(),
            every_model: false,
            every_build: false,
            modal: None,
            owned,
            colour: out::colour(),
            closing: false,
            note: None,
            busy: BTreeMap::new(),
            jobs: 0,
            replies,
            refresh,
        }
    }

    pub fn hits(&self) -> &[Value] {
        self.found
            .as_ref()
            .map(|f| f.hits.as_slice())
            .unwrap_or_default()
    }

    pub fn models(&self) -> Vec<&Value> {
        self.snapshot
            .iter()
            .flat_map(|s| array(&s.models["models"]))
            .filter(|model| self.every_model || models::removable(model))
            .collect()
    }

    pub fn builds(&self) -> Vec<&Value> {
        self.snapshot
            .iter()
            .flat_map(|s| array(&s.runtimes["engines"]))
            .filter(|row| self.every_build || runtime::carried(row))
            .collect()
    }

    /// The installations other computers asked for, waiting for an answer.
    pub fn asked(&self) -> Vec<&Value> {
        self.snapshot
            .iter()
            .flat_map(|s| array(&s.plans["plans"]))
            .filter(|request| requests::in_state(request, requests::ASKED))
            .collect()
    }

    pub fn computers(&self) -> Vec<Computer> {
        self.snapshot
            .as_ref()
            .map(|s| access::computers(&s.peers, &s.grants, &s.knocks))
            .unwrap_or_default()
    }

    /// How many requests and computers wait for an answer from this one.
    pub fn waiting(&self, tab: Tab) -> usize {
        match tab {
            Tab::Models => self.asked().len(),
            Tab::Access => self.computers().iter().filter(|c| c.waiting()).count(),
            _ => 0,
        }
    }

    fn count(&self, tab: Tab) -> usize {
        match tab {
            Tab::Explore => self.hits().len(),
            Tab::Models => self.models().len(),
            Tab::Runtime => self.builds().len(),
            Tab::Access => self.computers().len(),
            Tab::Overview | Tab::Account => 0,
        }
    }

    fn chosen(&self) -> Option<usize> {
        self.tables[self.tab.table()?].selected()
    }

    /// The actions on the chosen row.
    pub fn row_actions(&self) -> Vec<Action> {
        let (Some(at), Some(snapshot)) = (self.chosen(), &self.snapshot) else {
            return Vec::new();
        };
        match self.tab {
            Tab::Explore => self
                .hits()
                .get(at)
                .map(|hit| hit_actions(text(&hit["repo"]))),
            Tab::Models => self.models().get(at).map(|m| model_actions(m)),
            Tab::Runtime => self
                .builds()
                .get(at)
                .map(|row| build_actions(&snapshot.runtimes, row)),
            Tab::Access => self.computers().get(at).map(computer_actions),
            Tab::Overview | Tab::Account => None,
        }
        .unwrap_or_default()
    }

    /// The actions that belong to the open page rather than to a row.
    pub fn tab_actions(&self) -> Vec<Action> {
        let Some(snapshot) = &self.snapshot else {
            return Vec::new();
        };
        match self.tab {
            Tab::Overview => vec![Action {
                key: 'x',
                label: "Stop the Server",
                step: confirm(
                    "Stop the Server?",
                    vec![cell(if self.owned {
                        "This dashboard started it, so the dashboard closes with it."
                    } else {
                        "Apps here and on paired computers lose it until it starts again."
                    })],
                    run("Stopping the Server…", crate::cli::stop()),
                ),
            }],
            Tab::Explore => explore_actions(snapshot, self.kind),
            Tab::Models => {
                let mut actions = Vec::new();
                let asked: Vec<Value> = self.asked().into_iter().cloned().collect();
                if !asked.is_empty() {
                    actions.push(Action {
                        key: 'r',
                        label: "Review requests",
                        step: review(asked),
                    });
                }
                actions.push(Action {
                    key: 'a',
                    label: if self.every_model {
                        "Installed only"
                    } else {
                        "Show curated"
                    },
                    step: Step::View(|app| app.every_model = !app.every_model),
                });
                actions
            }
            Tab::Runtime => vec![
                Action {
                    key: 'c',
                    label: "Check for updates",
                    step: run("Checking each family's releases…", async {
                        let (summary, failures) = runtime::check().await?;
                        Ok(match failures.as_slice() {
                            [] => summary,
                            failures => format!("{summary} Not read: {}", failures.join("; ")),
                        })
                    }),
                },
                Action {
                    key: 'a',
                    label: if self.every_build {
                        "Carried only"
                    } else {
                        "Every build"
                    },
                    step: Step::View(|app| app.every_build = !app.every_build),
                },
            ],
            Tab::Access => Vec::new(),
            Tab::Account => account_actions(snapshot),
        }
    }

    /// What the chosen row is called, as the menu of its actions says.
    fn chosen_name(&self) -> String {
        let Some(at) = self.chosen() else {
            return String::new();
        };
        match self.tab {
            Tab::Explore => self.hits().get(at).map(|h| text(&h["repo"]).to_owned()),
            Tab::Models => self.models().get(at).map(|m| text(&m["id"]).to_owned()),
            Tab::Runtime => self.builds().get(at).map(|row| runtime::name_of(row)),
            Tab::Access => self.computers().get(at).map(|c| c.id.clone()),
            Tab::Overview | Tab::Account => None,
        }
        .unwrap_or_default()
    }

    pub fn busy(&self) -> Option<&str> {
        self.busy.values().next_back().map(String::as_str)
    }

    pub fn note(&self) -> Option<&Note> {
        self.note
            .as_ref()
            .filter(|note| note.until > Instant::now())
    }

    fn say(&mut self, text: impl Into<String>, tone: Tone) {
        self.note = Some(Note {
            text: text.into(),
            tone,
            until: Instant::now() + NOTE_FOR,
        });
    }

    pub fn read(&mut self, mut snapshot: Snapshot) {
        if self.scroll > 0 {
            self.scroll += snapshot.logs.len();
        }
        self.logs.extend(snapshot.logs.drain(..));
        let excess = self.logs.len().saturating_sub(LOG_ENTRIES);
        self.logs.drain(..excess);
        self.scroll = self.scroll.min(self.logs.len().saturating_sub(1));

        if let Some(before) = &self.snapshot {
            let was_linking = !before.account["linking"].is_null();
            let linked = snapshot.account["linked"].as_bool().unwrap_or_default();
            if was_linking && linked {
                self.say("Linked to your account.", Tone::Good);
            } else if was_linking && snapshot.account["linking"].is_null() {
                self.say("The link ended without an approval.", Tone::Bad);
            }
        }

        self.snapshot = Some(snapshot);
        self.clamp();
    }

    /// Keeps each table's chosen row among the rows it has.
    fn clamp(&mut self) {
        for tab in TABS {
            if let Some(table) = tab.table() {
                let count = self.count(tab);
                let at = self.tables[table].selected().unwrap_or_default();
                self.tables[table].select((count > 0).then(|| at.min(count - 1)));
            }
        }
    }

    pub fn failed(&mut self, error: String) {
        self.say(error, Tone::Bad);
    }

    pub fn reply(&mut self, job: u64, outcome: Result<Outcome>) {
        self.busy.remove(&job);
        self.refresh.notify_one();
        match outcome {
            Ok(Outcome::Done(sentence)) => self.say(sentence, Tone::Good),
            Ok(Outcome::Said(sentence)) => self.say(sentence, Tone::Plain),
            Ok(Outcome::Ask(modal)) => self.modal = Some(modal),
            Ok(Outcome::Found(found)) => {
                self.kind = found.kind;
                self.found = Some(found);
                self.tables[0].select(Some(0));
                self.clamp();
            }
            Err(error) => self.say(format!("{error:#}"), Tone::Bad),
        }
    }

    fn step(&mut self, step: Step) {
        match step {
            Step::Ask(modal) => self.modal = Some(modal),
            Step::View(change) => change(self),
            Step::Run { busy, job } => {
                let id = self.jobs;
                self.jobs += 1;
                self.busy.insert(id, busy);
                let replies = self.replies.clone();
                tokio::spawn(async move {
                    let _ = replies.send((id, job.await));
                });
            }
        }
    }

    /// Opens a page. Explore lists what trends on the Hub the first time
    /// it opens.
    fn open(&mut self, tab: Tab) {
        self.tab = tab;
        if tab == Tab::Explore && !self.explored {
            self.explored = true;
            self.step(search(String::new(), self.kind));
        }
    }

    pub fn event(&mut self, event: Event) {
        match event {
            Event::Key(key) if key.kind != KeyEventKind::Release => self.key(key),
            Event::Paste(pasted) => {
                if let Some(Modal::Input { value, .. }) = &mut self.modal {
                    value.push_str(pasted.trim());
                }
            }
            _ => {}
        }
    }

    fn key(&mut self, key: KeyEvent) {
        if key.modifiers.contains(KeyModifiers::CONTROL) && key.code == KeyCode::Char('c') {
            self.closing = true;
            return;
        }
        if self.modal.is_some() {
            self.modal_key(key);
            return;
        }
        match key.code {
            KeyCode::Char('q') => self.quit(),
            KeyCode::Tab | KeyCode::Right => self.turn(1),
            KeyCode::BackTab | KeyCode::Left => self.turn(TABS.len() - 1),
            KeyCode::Char(digit @ '1'..='6') => self.open(TABS[digit as usize - '1' as usize]),
            KeyCode::Up
            | KeyCode::Down
            | KeyCode::PageUp
            | KeyCode::PageDown
            | KeyCode::Home
            | KeyCode::End => self.go(key.code),
            KeyCode::Enter => self.menu(),
            KeyCode::Char(pressed) => {
                let action = self
                    .row_actions()
                    .into_iter()
                    .chain(self.tab_actions())
                    .find(|action| action.key == pressed);
                if let Some(action) = action {
                    self.step(action.step);
                }
            }
            _ => {}
        }
    }

    fn turn(&mut self, by: usize) {
        let at = TABS
            .iter()
            .position(|tab| *tab == self.tab)
            .unwrap_or_default();
        self.open(TABS[(at + by) % TABS.len()]);
    }

    /// Moves the chosen row. On API & access the page keys scroll the log
    /// beneath the table instead.
    fn go(&mut self, key: KeyCode) {
        let paging = matches!(
            key,
            KeyCode::PageUp | KeyCode::PageDown | KeyCode::Home | KeyCode::End
        );
        if self.tab == Tab::Access && paging {
            let last = self.logs.len().saturating_sub(1);
            self.scroll = match key {
                KeyCode::PageUp => self.scroll + 10,
                KeyCode::PageDown => self.scroll.saturating_sub(10),
                KeyCode::Home => last,
                _ => 0,
            }
            .min(last);
            return;
        }
        let Some(table) = self.tab.table() else {
            return;
        };
        let count = self.count(self.tab);
        let last = count.saturating_sub(1);
        let at = self.tables[table].selected().unwrap_or_default();
        let next = match key {
            KeyCode::Up => at.saturating_sub(1),
            KeyCode::Down => at + 1,
            KeyCode::PageUp => at.saturating_sub(10),
            KeyCode::PageDown => at + 10,
            KeyCode::Home => 0,
            _ => last,
        };
        self.tables[table].select((count > 0).then(|| next.min(last)));
    }

    /// The chosen row's actions, in a menu.
    fn menu(&mut self) {
        let actions = self.row_actions();
        if actions.is_empty() {
            return;
        }
        let title = self.chosen_name();
        self.modal = Some(menu(title, actions));
    }

    fn quit(&mut self) {
        if self.owned {
            self.modal = Some(Modal::Confirm {
                title: "Quit?".to_owned(),
                lines: vec![cell("The Server this dashboard started stops with it.")],
                then: Box::new(Step::View(|app| app.closing = true)),
            });
        } else {
            self.closing = true;
        }
    }

    fn modal_key(&mut self, key: KeyEvent) {
        let Some(modal) = &mut self.modal else {
            return;
        };
        match modal {
            Modal::Pick { rows, at, .. } => {
                let last = rows.len().saturating_sub(1);
                match key.code {
                    KeyCode::Up => *at = at.saturating_sub(1),
                    KeyCode::Down => *at = (*at + 1).min(last),
                    KeyCode::PageUp => *at = at.saturating_sub(10),
                    KeyCode::PageDown => *at = (*at + 10).min(last),
                    KeyCode::Home => *at = 0,
                    KeyCode::End => *at = last,
                    KeyCode::Enter => {
                        if let Some(Modal::Pick { then, at, .. }) = self.modal.take() {
                            self.step(then(at));
                        }
                    }
                    KeyCode::Esc => self.modal = None,
                    _ => {}
                }
            }
            Modal::Confirm { .. } => {
                if let Some(Modal::Confirm { then, .. }) = self.modal.take() {
                    if matches!(key.code, KeyCode::Char('y' | 'Y')) {
                        self.step(*then);
                    }
                }
            }
            Modal::Input { value, kind, .. } => match key.code {
                KeyCode::Char(typed) => value.push(typed),
                KeyCode::Backspace => {
                    value.pop();
                }
                KeyCode::Tab => {
                    if let Some(kind) = kind {
                        *kind = (*kind + 1) % models::TASKS.len();
                    }
                }
                KeyCode::Enter => {
                    if let Some(Modal::Input {
                        then, value, kind, ..
                    }) = self.modal.take()
                    {
                        self.step(then(value.trim().to_owned(), kind));
                    }
                }
                KeyCode::Esc => self.modal = None,
                _ => {}
            },
        }
    }
}

/// A job whose answer is a sentence saying what it did.
fn run(
    busy: impl Into<String>,
    work: impl Future<Output = Result<String>> + Send + 'static,
) -> Step {
    Step::Run {
        busy: busy.into(),
        job: Box::pin(async move { work.await.map(Outcome::Done) }),
    }
}

/// A job whose answer decides what comes next.
fn ask(
    busy: impl Into<String>,
    work: impl Future<Output = Result<Outcome>> + Send + 'static,
) -> Step {
    Step::Run {
        busy: busy.into(),
        job: Box::pin(work),
    }
}

fn confirm(title: impl Into<String>, lines: Vec<Vec<Span>>, then: Step) -> Step {
    Step::Ask(Modal::Confirm {
        title: title.into(),
        lines,
        then: Box::new(then),
    })
}

/// A menu of actions, each named by its key and label.
fn menu(title: String, actions: Vec<Action>) -> Modal {
    let rows = actions
        .iter()
        .map(|action| {
            vec![
                vec![span(action.key.to_string(), Tone::Dim)],
                cell(action.label),
            ]
        })
        .collect();
    let mut steps: Vec<Step> = actions.into_iter().map(|action| action.step).collect();
    Modal::Pick {
        title,
        headings: &[],
        rows,
        at: 0,
        then: Box::new(move |index| steps.swap_remove(index)),
    }
}

fn model_actions(model: &Value) -> Vec<Action> {
    let id = text(&model["id"]).to_owned();
    let mut actions = Vec::new();
    if models::loadable(model) {
        let id = id.clone();
        actions.push(Action {
            key: 'l',
            label: "Load",
            step: run(format!("Loading {id}…"), async move {
                models::load(&id).await
            }),
        });
    }
    if models::unloadable(model) {
        let id = id.clone();
        actions.push(Action {
            key: 'u',
            label: "Unload",
            step: run(format!("Unloading {id}…"), async move {
                models::unload(&id).await
            }),
        });
    }
    if models::downloading(model) {
        let id = id.clone();
        actions.push(Action {
            key: 'c',
            label: "Stop the download",
            step: run(format!("Stopping {id}…"), async move {
                models::cancel(&id).await
            }),
        });
    }
    if models::installable(model) {
        let id = id.clone();
        actions.push(Action {
            key: 'i',
            label: "Install and download",
            step: confirm(
                format!("Install {id}?"),
                models::curated_lines(model),
                run(format!("Starting {id}…"), async move {
                    models::pull(&id).await
                }),
            ),
        });
    }
    if models::removable(model) {
        actions.push(Action {
            key: 'd',
            label: "Delete model",
            step: confirm(
                format!("Delete {id} and its files?"),
                Vec::new(),
                run(format!("Deleting {id}…"), async move {
                    models::remove(&id).await
                }),
            ),
        });
    }
    actions
}

/// The requests other computers made, then the answer to the one picked.
fn review(asked: Vec<Value>) -> Step {
    let rows = asked.iter().map(requests::cells).collect();
    Step::Ask(Modal::Pick {
        title: "Requests from other computers".to_owned(),
        headings: &requests::HEADINGS,
        rows,
        at: 0,
        then: Box::new(move |index| {
            let request = asked[index].clone();
            let answers = [
                ('a', "Approve", "approve", "Approved", "Approving…"),
                ('d', "Deny", "deny", "Denied", "Denying…"),
            ];
            let actions = answers
                .into_iter()
                .map(|(key, label, decision, done, busy)| {
                    let request = request.clone();
                    Action {
                        key,
                        label,
                        step: run(busy, async move {
                            requests::answer(&request, decision, done).await
                        }),
                    }
                })
                .collect();
            Step::Ask(menu(text(&request["model"]["id"]).to_owned(), actions))
        }),
    })
}

fn explore_actions(snapshot: &Snapshot, kind: usize) -> Vec<Action> {
    let held = huggingface::held(&snapshot.token);
    let mut actions = vec![
        Action {
            key: 's',
            label: "Search",
            step: Step::Ask(Modal::Input {
                title: "Search the Hugging Face Hub".to_owned(),
                secret: false,
                value: String::new(),
                kind: Some(kind),
                then: Box::new(|query, kind| search(query, kind.unwrap_or_default())),
            }),
        },
        Action {
            key: 't',
            label: if held {
                "Replace the token"
            } else {
                "Save a token"
            },
            step: Step::Ask(Modal::Input {
                title: "Hugging Face access token".to_owned(),
                secret: true,
                value: String::new(),
                kind: None,
                then: Box::new(|token, _| {
                    run("Saving the token…", async move {
                        huggingface::hold(&token).await
                    })
                }),
            }),
        },
    ];
    if held {
        actions.push(Action {
            key: 'f',
            label: "Forget the token",
            step: run("Forgetting the token…", huggingface::forget()),
        });
    }
    actions
}

/// A search of the Hub among one kind of model; an empty query lists what
/// trends.
fn search(query: String, kind: usize) -> Step {
    let (task, label) = models::TASKS[kind];
    let busy = if query.is_empty() {
        "Reading what trends on the Hub…".to_owned()
    } else {
        format!("Searching the Hub for {query}…")
    };
    ask(busy, async move {
        let hits = models::search_hub(&query, task).await?;
        let title = if query.is_empty() {
            format!("Trending · {label}")
        } else {
            format!("“{query}” · {label}")
        };
        Ok(Outcome::Found(Found { title, kind, hits }))
    })
}

fn hit_actions(repo: &str) -> Vec<Action> {
    vec![Action {
        key: 'i',
        label: "Install and download",
        step: files(repo.to_owned()),
    }]
}

fn files(repo: String) -> Step {
    ask(format!("Reading {repo}…"), async move {
        let mut candidates = models::runnable(&repo).await?;
        Ok(Outcome::Ask(Modal::Pick {
            title: format!("Which file of {repo}?"),
            headings: &models::FILE_HEADINGS,
            rows: candidates.iter().map(models::file_cells).collect(),
            at: 0,
            then: Box::new(move |index| projector(repo, candidates.swap_remove(index))),
        }))
    })
}

fn projector(repo: String, candidate: Value) -> Step {
    let options = models::projectors(&candidate);
    if options.len() > 1 {
        return Step::Ask(Modal::Pick {
            title: "This model sees pictures through a projector. Which one?".to_owned(),
            headings: &[],
            rows: options.iter().map(models::projector_cells).collect(),
            at: 0,
            then: Box::new(move |index| {
                let path = text(&options[index]["path"]).to_owned();
                prepare(repo, candidate, Some(path))
            }),
        });
    }
    let only = options
        .first()
        .map(|option| text(&option["path"]).to_owned());
    prepare(repo, candidate, only)
}

fn prepare(repo: String, candidate: Value, projector: Option<String>) -> Step {
    ask("Planning the installation…", async move {
        let plan = models::prepare(&repo, &candidate, projector.as_deref()).await?;
        if text(&plan["state"]) == "ready" {
            return Ok(Outcome::Said(format!(
                "{} is already installed.",
                text(&plan["model"]["id"])
            )));
        }
        Ok(Outcome::Ask(Modal::Confirm {
            title: "Install it?".to_owned(),
            lines: models::plan_lines(&plan),
            then: Box::new(run("Starting the installation…", async move {
                requests::answer(&plan, "approve", "Approved").await
            })),
        }))
    })
}

fn build_actions(doc: &Value, row: &Value) -> Vec<Action> {
    let build = runtime::name_of(row);
    let mut actions = Vec::new();
    if runtime::installable(row) {
        let build = build.clone();
        actions.push(Action {
            key: 'i',
            label: "Install",
            step: run(format!("Starting {build}…"), async move {
                runtime::fetch(&build).await
            }),
        });
    }
    if runtime::idle(doc, row) {
        let chosen = row.clone();
        actions.push(Action {
            key: 'u',
            label: "Use this build",
            step: run(format!("Switching to {build}…"), async move {
                runtime::activate(&chosen).await
            }),
        });
        let chosen = row.clone();
        actions.push(Action {
            key: 'r',
            label: "Remove",
            step: confirm(
                format!("Remove {build}?"),
                Vec::new(),
                run(format!("Removing {build}…"), async move {
                    runtime::remove(&chosen).await
                }),
            ),
        });
    }
    actions
}

fn computer_actions(computer: &Computer) -> Vec<Action> {
    let mut actions = Vec::new();
    let answers = [
        ('a', "Allow", true, computer.allowable()),
        ('r', "Refuse", false, computer.waiting()),
    ];
    for (key, label, allow, _) in answers.into_iter().filter(|answer| answer.3) {
        let id = computer.id.clone();
        actions.push(Action {
            key,
            label,
            step: run(
                "Answering…",
                async move { access::answer(&id, allow).await },
            ),
        });
    }
    if computer.allowed {
        let id = computer.id.clone();
        actions.push(Action {
            key: 'v',
            label: "Revoke",
            step: run("Taking the allowance back…", async move {
                access::revoke(&id).await
            }),
        });
    }
    actions
}

fn account_actions(snapshot: &Snapshot) -> Vec<Action> {
    let link = &snapshot.account;
    if link["linked"].as_bool().unwrap_or_default() {
        return vec![Action {
            key: 'u',
            label: "Unlink",
            step: confirm(
                "Unlink this device from your account?",
                Vec::new(),
                run("Unlinking…", account::unlink()),
            ),
        }];
    }
    vec![Action {
        key: 'l',
        label: if link["linking"].is_null() {
            "Sign in and link"
        } else {
            "Open the page again"
        },
        step: ask("Opening the link…", async {
            account::begin_link().await?;
            Ok(Outcome::Said(
                "Open the address on this page to approve this device.".to_owned(),
            ))
        }),
    }]
}
