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
use tokio::sync::{mpsc, Notify};

use hearthd::contract::CatalogModel;
use hearthd::diagnostics::{Entry, KEPT};
use hearthd::huggingface::{Candidate, Found};
use hearthd::plans::Plan;
use hearthd::server::{EngineListing, Runtimes};

use super::feed::Snapshot;
use crate::cli::access::{self, Computer};
use crate::cli::out::{cell, Span, Tone};
use crate::cli::{account, huggingface, models, requests, runtime};

/// How long a sentence about what was done stays on screen.
const NOTE_FOR: Duration = Duration::from_secs(6);

/// The pages, in the order `TABS` lists them.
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
    Searched(Results),
}

pub struct Results {
    /// What was searched for, and among which kind of model.
    pub title: String,
    /// The kind searched among, an index into `models::TASKS`.
    kind: usize,
    pub hits: Vec<Found>,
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
    /// Actions, picked with the arrow keys or by their own keys.
    Menu {
        title: String,
        actions: Vec<Action>,
        at: usize,
    },
    /// Yes, or anything else for no.
    Confirm {
        title: String,
        lines: Vec<Vec<Span>>,
        then: Box<Step>,
    },
    /// What to search the Hub for, and the kind of model, an index into
    /// `models::TASKS`.
    Search { value: String, kind: usize },
    /// A Hugging Face token, shown only as dots.
    Token { value: String },
}

pub struct Action {
    pub key: char,
    pub label: &'static str,
    step: Step,
}

pub struct Note {
    pub text: String,
    pub tone: Tone,
    until: Instant,
}

pub struct App {
    pub tab: Tab,
    pub snapshot: Snapshot,
    pub found: Option<Results>,
    /// Whether Explore has searched since the dashboard opened.
    explored: bool,
    /// The kind of model Explore searches among, an index into
    /// `models::TASKS`.
    kind: usize,
    pub logs: VecDeque<Entry>,
    /// How many entries the log is scrolled back from its newest.
    pub scroll: usize,
    /// Each page's table, in the order `TABS` lists the pages.
    pub tables: [TableState; 6],
    pub every_model: bool,
    every_build: bool,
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

impl App {
    pub fn new(
        mut snapshot: Snapshot,
        owned: bool,
        replies: mpsc::UnboundedSender<(u64, Result<Outcome>)>,
        refresh: Arc<Notify>,
    ) -> App {
        let logs = std::mem::take(&mut snapshot.logs).into();
        App {
            tab: Tab::Overview,
            snapshot,
            found: None,
            explored: false,
            kind: 0,
            logs,
            scroll: 0,
            tables: Default::default(),
            every_model: false,
            every_build: false,
            modal: None,
            owned,
            colour: hearthd::log::colour(),
            closing: false,
            note: None,
            busy: BTreeMap::new(),
            jobs: 0,
            replies,
            refresh,
        }
    }

    fn hits(&self) -> &[Found] {
        self.found
            .as_ref()
            .map(|f| f.hits.as_slice())
            .unwrap_or_default()
    }

    pub fn models(&self) -> Vec<&CatalogModel> {
        self.snapshot
            .models
            .models
            .iter()
            .filter(|model| self.every_model || models::held(model))
            .collect()
    }

    pub fn builds(&self) -> Vec<&EngineListing> {
        self.snapshot
            .runtimes
            .engines
            .iter()
            .filter(|row| self.every_build || runtime::carried(row))
            .collect()
    }

    /// The installations other computers asked for, waiting for an answer.
    pub fn asked(&self) -> Vec<&Plan> {
        self.snapshot
            .plans
            .plans
            .iter()
            .filter(|plan| requests::asked(plan))
            .collect()
    }

    pub fn computers(&self) -> Vec<Computer> {
        let snapshot = &self.snapshot;
        access::computers(&snapshot.peers, &snapshot.surfaces, &snapshot.knocks)
    }

    /// How many requests and computers wait for an answer from this one.
    pub fn waiting(&self, tab: Tab) -> usize {
        match tab {
            Tab::Models => self.asked().len(),
            Tab::Access => self.computers().iter().filter(|c| c.waiting()).count(),
            _ => 0,
        }
    }

    /// The names of a page's rows, in the order the page lists them.
    fn names(&self, tab: Tab) -> Vec<String> {
        match tab {
            Tab::Explore => self.hits().iter().map(|hit| hit.repo.clone()).collect(),
            Tab::Models => self.models().iter().map(|model| model.id.clone()).collect(),
            Tab::Runtime => self.builds().into_iter().map(runtime::name_of).collect(),
            Tab::Access => self.computers().into_iter().map(|c| c.id).collect(),
            Tab::Overview | Tab::Account => Vec::new(),
        }
    }

    /// The chosen row's name, as the menu of its actions is titled, and
    /// its actions.
    fn chosen(&self) -> Option<(String, Vec<Action>)> {
        let at = self.tables[self.tab as usize].selected()?;
        match self.tab {
            Tab::Explore => self
                .hits()
                .get(at)
                .map(|hit| (hit.repo.clone(), hit_actions(&hit.repo))),
            Tab::Models => self
                .models()
                .get(at)
                .map(|model| (model.id.clone(), model_actions(model))),
            Tab::Runtime => self.builds().get(at).map(|row| {
                (
                    runtime::name_of(row),
                    build_actions(&self.snapshot.runtimes, row),
                )
            }),
            Tab::Access => self
                .computers()
                .into_iter()
                .nth(at)
                .map(|computer| (computer.id.clone(), computer_actions(&computer))),
            Tab::Overview | Tab::Account => None,
        }
    }

    /// The actions on the chosen row.
    pub fn row_actions(&self) -> Vec<Action> {
        self.chosen()
            .map(|(_, actions)| actions)
            .unwrap_or_default()
    }

    /// The actions that belong to the open page rather than to a row.
    pub fn tab_actions(&self) -> Vec<Action> {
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
            Tab::Explore => explore_actions(self.snapshot.token.stored, self.kind),
            Tab::Models => {
                let mut actions = Vec::new();
                let asked: Vec<Plan> = self.asked().into_iter().cloned().collect();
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
                        "Show recommended"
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
                        let (summary, failures) = runtime::check(None).await?;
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
            Tab::Account => account_actions(&self.snapshot),
        }
    }

    pub fn busy(&self) -> Option<&str> {
        self.busy.values().next_back().map(String::as_str)
    }

    pub fn note(&self) -> Option<&Note> {
        self.note
            .as_ref()
            .filter(|note| note.until > Instant::now())
    }

    /// Whether the screen changes on its own: a spinner turns, or a note
    /// is still to be cleared.
    pub fn animating(&self) -> bool {
        self.busy().is_some() || self.note().is_some()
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
        let excess = self.logs.len().saturating_sub(KEPT);
        self.logs.drain(..excess);
        self.scroll = self.scroll.min(self.logs.len().saturating_sub(1));

        if self.snapshot.account.linking.is_some() {
            if snapshot.account.linked {
                self.say("Linked to your account.", Tone::Good);
            } else if snapshot.account.linking.is_none() {
                self.say(account::UNAPPROVED, Tone::Bad);
            }
        }

        self.relist(|app| app.snapshot = snapshot);
    }

    /// Changes the rows the pages list, keeping each page's chosen row
    /// where it is still listed, and within the rows where it is not.
    fn relist(&mut self, change: impl FnOnce(&mut App)) {
        let chosen = TABS.map(|tab| {
            let at = self.tables[tab as usize].selected()?;
            self.names(tab).into_iter().nth(at)
        });
        change(self);
        for (tab, name) in TABS.into_iter().zip(chosen) {
            let names = self.names(tab);
            let table = &mut self.tables[tab as usize];
            let at = name
                .and_then(|name| names.iter().position(|n| *n == name))
                .or(table.selected())
                .unwrap_or_default();
            table.select((!names.is_empty()).then(|| at.min(names.len() - 1)));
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
            Ok(Outcome::Searched(results)) => {
                self.kind = results.kind;
                let first = (!results.hits.is_empty()).then_some(0);
                self.found = Some(results);
                self.tables[Tab::Explore as usize].select(first);
            }
            Err(error) => self.say(format!("{error:#}"), Tone::Bad),
        }
    }

    fn step(&mut self, step: Step) {
        match step {
            Step::Ask(modal) => self.modal = Some(modal),
            Step::View(change) => self.relist(change),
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
        if let Event::Key(key) = event {
            if key.kind != KeyEventKind::Release {
                self.key(key);
            }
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
            KeyCode::Enter => {
                if let Some((title, actions)) = self.chosen().filter(|(_, a)| !a.is_empty()) {
                    self.modal = Some(Modal::Menu {
                        title,
                        actions,
                        at: 0,
                    });
                }
            }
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
        self.open(TABS[(self.tab as usize + by) % TABS.len()]);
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
        let count = self.names(self.tab).len();
        let table = &mut self.tables[self.tab as usize];
        let at = table.selected().unwrap_or_default();
        table.select((count > 0).then(|| moved(at, count, key)));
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
        let moving = matches!(
            key.code,
            KeyCode::Up
                | KeyCode::Down
                | KeyCode::PageUp
                | KeyCode::PageDown
                | KeyCode::Home
                | KeyCode::End
        );
        match (modal, key.code) {
            (_, KeyCode::Esc) => self.modal = None,
            (Modal::Pick { rows, at, .. }, _) if moving => *at = moved(*at, rows.len(), key.code),
            (Modal::Menu { actions, at, .. }, _) if moving => {
                *at = moved(*at, actions.len(), key.code)
            }
            (Modal::Pick { .. }, KeyCode::Enter) => {
                if let Some(Modal::Pick { then, at, .. }) = self.modal.take() {
                    self.step(then(at));
                }
            }
            (Modal::Menu { actions, at, .. }, pressed) => {
                let index = match pressed {
                    KeyCode::Enter => Some(*at),
                    KeyCode::Char(typed) => actions.iter().position(|a| a.key == typed),
                    _ => None,
                };
                if let Some(index) = index {
                    if let Some(Modal::Menu { mut actions, .. }) = self.modal.take() {
                        self.step(actions.swap_remove(index).step);
                    }
                }
            }
            (Modal::Confirm { .. }, pressed) => {
                if let Some(Modal::Confirm { then, .. }) = self.modal.take() {
                    if matches!(pressed, KeyCode::Char('y' | 'Y')) {
                        self.step(*then);
                    }
                }
            }
            (Modal::Search { value, .. } | Modal::Token { value }, KeyCode::Char(typed)) => {
                value.push(typed)
            }
            (Modal::Search { value, .. } | Modal::Token { value }, KeyCode::Backspace) => {
                value.pop();
            }
            (Modal::Search { kind, .. }, KeyCode::Tab) => *kind = (*kind + 1) % models::TASKS.len(),
            (Modal::Search { .. } | Modal::Token { .. }, KeyCode::Enter) => {
                match self.modal.take() {
                    Some(Modal::Search { value, kind }) => {
                        self.step(search(value.trim().to_owned(), kind))
                    }
                    Some(Modal::Token { value }) => self
                        .step(run("Saving the token…", async move {
                            huggingface::hold(value.trim()).await
                        })),
                    _ => {}
                }
            }
            _ => {}
        }
    }
}

/// Where a list's chosen row moves on a key, among `count` rows.
fn moved(at: usize, count: usize, key: KeyCode) -> usize {
    let next = match key {
        KeyCode::Up => at.saturating_sub(1),
        KeyCode::Down => at + 1,
        KeyCode::PageUp => at.saturating_sub(10),
        KeyCode::PageDown => at + 10,
        KeyCode::Home => 0,
        KeyCode::End => count,
        _ => at,
    };
    next.min(count.saturating_sub(1))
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

fn model_actions(model: &CatalogModel) -> Vec<Action> {
    let id = model.id.clone();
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
fn review(asked: Vec<Plan>) -> Step {
    let rows = asked.iter().map(requests::cells).collect();
    Step::Ask(Modal::Pick {
        title: "Requests from other computers".to_owned(),
        headings: &requests::HEADINGS,
        rows,
        at: 0,
        then: Box::new(move |index| {
            let plan = asked[index].clone();
            let denied = plan.clone();
            Step::Ask(Modal::Menu {
                title: plan.model.id.clone(),
                actions: vec![
                    Action {
                        key: 'a',
                        label: "Approve",
                        step: run("Approving…", async move { requests::approve(&plan).await }),
                    },
                    Action {
                        key: 'd',
                        label: "Deny",
                        step: run("Denying…", async move { requests::deny(&denied).await }),
                    },
                ],
                at: 0,
            })
        }),
    })
}

fn explore_actions(token_held: bool, kind: usize) -> Vec<Action> {
    let mut actions = vec![
        Action {
            key: 's',
            label: "Search",
            step: Step::Ask(Modal::Search {
                value: String::new(),
                kind,
            }),
        },
        Action {
            key: 't',
            label: if token_held {
                "Replace the token"
            } else {
                "Save a token"
            },
            step: Step::Ask(Modal::Token {
                value: String::new(),
            }),
        },
    ];
    if token_held {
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
            format!("Trending ({label})")
        } else {
            format!("“{query}” ({label})")
        };
        Ok(Outcome::Searched(Results { title, kind, hits }))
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

fn projector(repo: String, candidate: Candidate) -> Step {
    if let Some(unasked) = models::unasked_projector(&candidate) {
        return prepare(repo, candidate, unasked);
    }
    Step::Ask(Modal::Pick {
        title: models::PROJECTOR_QUESTION.to_owned(),
        headings: &[],
        rows: candidate
            .projector_options
            .iter()
            .map(models::projector_cells)
            .collect(),
        at: 0,
        then: Box::new(move |index| {
            let path = candidate.projector_options[index].path.clone();
            prepare(repo, candidate, Some(path))
        }),
    })
}

fn prepare(repo: String, candidate: Candidate, projector: Option<String>) -> Step {
    ask("Planning the installation…", async move {
        let plan = models::prepare(&repo, &candidate, projector.as_deref()).await?;
        if let Some(said) = models::done_already(&plan) {
            return Ok(Outcome::Said(said));
        }
        Ok(Outcome::Ask(Modal::Confirm {
            title: "Install it?".to_owned(),
            lines: models::plan_lines(&plan),
            then: Box::new(run("Starting the installation…", async move {
                requests::approve(&plan).await
            })),
        }))
    })
}

fn build_actions(runtimes: &Runtimes, row: &EngineListing) -> Vec<Action> {
    let build = runtime::name_of(row);
    let mut actions = Vec::new();
    let family = row.row.spec.engine.clone();
    let switch = runtimes.switches.get(&family);
    if let Some(switch) = switch.filter(|switch| switch.to == build && !switch.switching) {
        let family = family.clone();
        actions.push(Action {
            key: 'x',
            label: if switch.update {
                "Cancel update"
            } else {
                "Cancel install"
            },
            step: run(format!("Stopping {family}'s switch…"), async move {
                runtime::cancel(&family).await
            }),
        });
    }
    if let Some(update) = runtime::newer_of(runtimes, row).filter(|_| switch.is_none()) {
        let family = family.clone();
        actions.push(Action {
            key: 'n',
            label: "Install update",
            step: run(format!("Starting {}…", update.to), async move {
                runtime::update(&family)
                    .await
                    .map(|to| format!("Installing {to}"))
            }),
        });
    }
    if runtime::installable(runtimes, row) {
        let build = build.clone();
        actions.push(Action {
            key: 'i',
            label: "Install",
            step: run(format!("Starting {build}…"), async move {
                runtime::fetch(&build).await
            }),
        });
    }
    if runtime::removable(row) {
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
    if computer.allowable() {
        let id = computer.id.clone();
        actions.push(Action {
            key: 'a',
            label: "Allow",
            step: run("Answering…", async move {
                access::answer(&id, true, false).await
            }),
        });
    }
    if computer.waiting() {
        let id = computer.id.clone();
        actions.push(Action {
            key: 'r',
            label: "Refuse",
            step: run("Answering…", async move {
                access::answer(&id, false, false).await
            }),
        });
    }
    if computer.switchable() {
        let id = computer.id.clone();
        let on = !computer.manages;
        actions.push(Action {
            key: 'm',
            label: if on { "Let manage" } else { "Stop managing" },
            step: run("Changing…", async move { access::manage(&id, on).await }),
        });
    }
    if computer.revocable() {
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
    if link.linked {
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
        label: if link.linking.is_none() {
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
