//! The dashboard's state: the open tab, the chosen row, the question on
//! screen, and the actions each row and tab offers. Every action is a
//! verb's own, run off the drawing loop.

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
use crate::cli::out::{self, cell, span, Span, Tone};
use crate::cli::{account, huggingface, models, peers, plans, runtimes, text};

/// As many log entries as the daemon's own buffer holds.
const LOG_ENTRIES: usize = 1000;

/// How long a sentence about what was done stays on screen.
const NOTE_FOR: Duration = Duration::from_secs(6);

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Tab {
    Overview,
    Models,
    Runtimes,
    Plans,
    Peers,
    Logs,
}

pub const TABS: [Tab; 6] = [
    Tab::Overview,
    Tab::Models,
    Tab::Runtimes,
    Tab::Plans,
    Tab::Peers,
    Tab::Logs,
];

impl Tab {
    pub fn title(self) -> &'static str {
        match self {
            Tab::Overview => "Overview",
            Tab::Models => "Models",
            Tab::Runtimes => "Runtimes",
            Tab::Plans => "Plans",
            Tab::Peers => "Peers",
            Tab::Logs => "Logs",
        }
    }

    /// Which of the dashboard's tables the tab lists its rows in.
    pub fn table(self) -> Option<usize> {
        match self {
            Tab::Models => Some(0),
            Tab::Runtimes => Some(1),
            Tab::Plans => Some(2),
            Tab::Peers => Some(3),
            Tab::Overview | Tab::Logs => None,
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
    /// The address a person approves the link at, until they have.
    Link { url: String, opened: Instant },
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

/// A computer the Server knows of: connected now, allowed, or one that
/// dialled.
pub struct Computer {
    pub id: String,
    pub connected_at: Option<u64>,
    pub allowed: bool,
    pub knock: Option<Value>,
}

pub const COMPUTER_HEADINGS: [&str; 4] = ["COMPUTER", "STATE", "DIALS", "LAST DIAL"];

impl Computer {
    fn named(id: String) -> Computer {
        Computer {
            id,
            connected_at: None,
            allowed: false,
            knock: None,
        }
    }

    fn waiting(&self) -> bool {
        !self.allowed && self.knock.as_ref().is_some_and(peers::waiting)
    }

    /// Connected computers first, then those waiting for an answer.
    fn rank(&self) -> u8 {
        match (self.connected_at, self.waiting(), self.allowed) {
            (Some(_), _, _) => 0,
            (None, true, _) => 1,
            (None, false, true) => 2,
            (None, false, false) => 3,
        }
    }

    pub fn cells(&self) -> Vec<Vec<Span>> {
        let state = match (self.connected_at, &self.knock) {
            (Some(at), _) => vec![
                span("connected", Tone::Good),
                span(
                    format!(" for {}", out::seconds(peers::since(at))),
                    Tone::Dim,
                ),
            ],
            (None, _) if self.allowed => cell("allowed"),
            // An approved knock without a grant is an allowance revoked
            // since; the computer's next dial makes the knock wait again.
            (None, Some(knock)) if knock["approved"].as_bool() == Some(true) => {
                vec![span("allowance taken back", Tone::Dim)]
            }
            (None, Some(knock)) => vec![peers::answer_of(knock)],
            (None, None) => Vec::new(),
        };
        let (dials, last) = match &self.knock {
            Some(knock) => (
                knock["dials"].as_u64().unwrap_or_default().to_string(),
                format!(
                    "{} ago",
                    out::seconds(peers::since(knock["lastSeen"].as_u64().unwrap_or_default()))
                ),
            ),
            None => (String::new(), String::new()),
        };
        vec![
            cell(&self.id),
            state,
            cell(dials),
            vec![span(last, Tone::Dim)],
        ]
    }
}

pub struct App {
    pub tab: Tab,
    pub snapshot: Option<Snapshot>,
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
            .filter(|row| self.every_build || runtimes::carried(row))
            .collect()
    }

    pub fn plans(&self) -> Vec<&Value> {
        self.snapshot
            .iter()
            .flat_map(|s| array(&s.plans["plans"]))
            .collect()
    }

    pub fn computers(&self) -> Vec<Computer> {
        let Some(snapshot) = &self.snapshot else {
            return Vec::new();
        };
        let mut known: BTreeMap<String, Computer> = BTreeMap::new();
        for peer in array(&snapshot.peers) {
            let id = text(&peer["id"]).to_owned();
            known
                .entry(id.clone())
                .or_insert_with(|| Computer::named(id))
                .connected_at = peer["connectedAt"].as_u64();
        }
        for grant in array(&snapshot.grants) {
            let id = text(grant).to_owned();
            known
                .entry(id.clone())
                .or_insert_with(|| Computer::named(id))
                .allowed = true;
        }
        for knock in array(&snapshot.knocks) {
            let id = text(&knock["endpointId"]).to_owned();
            known
                .entry(id.clone())
                .or_insert_with(|| Computer::named(id))
                .knock = Some(knock.clone());
        }
        let mut computers: Vec<Computer> = known.into_values().collect();
        computers.sort_by_key(Computer::rank);
        computers
    }

    /// How many plans and computers wait for an answer from this one.
    pub fn waiting(&self, tab: Tab) -> usize {
        match tab {
            Tab::Plans => self
                .plans()
                .iter()
                .filter(|plan| plans::in_state(plan, plans::ASKED))
                .count(),
            Tab::Peers => self.computers().iter().filter(|c| c.waiting()).count(),
            _ => 0,
        }
    }

    fn count(&self, tab: Tab) -> usize {
        match tab {
            Tab::Overview => 0,
            Tab::Models => self.models().len(),
            Tab::Runtimes => self.builds().len(),
            Tab::Plans => self.plans().len(),
            Tab::Peers => self.computers().len(),
            Tab::Logs => self.logs.len(),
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
            Tab::Models => self.models().get(at).map(|m| model_actions(m)),
            Tab::Runtimes => self
                .builds()
                .get(at)
                .map(|row| build_actions(&snapshot.runtimes, row)),
            Tab::Plans => self.plans().get(at).map(|plan| plan_actions(plan)),
            Tab::Peers => self.computers().get(at).map(computer_actions),
            Tab::Overview | Tab::Logs => None,
        }
        .unwrap_or_default()
    }

    /// The actions that belong to the open tab rather than to a row.
    pub fn tab_actions(&self) -> Vec<Action> {
        match self.tab {
            Tab::Overview => self
                .snapshot
                .as_ref()
                .map(|snapshot| overview_actions(snapshot, self.owned))
                .unwrap_or_default(),
            Tab::Models => vec![
                Action {
                    key: 's',
                    label: "Search the Hub",
                    step: search(),
                },
                Action {
                    key: 'a',
                    label: if self.every_model {
                        "Installed only"
                    } else {
                        "Every model"
                    },
                    step: Step::View(|app| app.every_model = !app.every_model),
                },
            ],
            Tab::Runtimes => vec![
                Action {
                    key: 'r',
                    label: "Read the releases again",
                    step: run("Reading each family's releases…", async {
                        let (summary, failures) = runtimes::refresh().await?;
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
            Tab::Plans | Tab::Peers | Tab::Logs => Vec::new(),
        }
    }

    /// What the chosen row is called, as the menu of its actions says.
    fn chosen_name(&self) -> String {
        let Some(at) = self.chosen() else {
            return String::new();
        };
        match self.tab {
            Tab::Models => self.models().get(at).map(|m| text(&m["id"]).to_owned()),
            Tab::Runtimes => self.builds().get(at).map(|row| runtimes::name_of(row)),
            Tab::Plans => self
                .plans()
                .get(at)
                .map(|plan| text(&plan["model"]["id"]).to_owned()),
            Tab::Peers => self.computers().get(at).map(|c| c.id.clone()),
            Tab::Overview | Tab::Logs => None,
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

        let link_opened = match &self.modal {
            Some(Modal::Link { opened, .. }) => Some(*opened),
            _ => None,
        };
        if let Some(opened) = link_opened {
            if snapshot.account["linked"].as_bool().unwrap_or_default() {
                self.modal = None;
                self.say("Linked.", Tone::Good);
            } else if snapshot.taken > opened && snapshot.account["linking"].is_null() {
                self.modal = None;
                self.say("The link ended without an approval.", Tone::Bad);
            }
        }

        self.snapshot = Some(snapshot);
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
            KeyCode::Char(digit @ '1'..='6') => {
                self.tab = TABS[digit as usize - '1' as usize];
            }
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
        self.tab = TABS[(at + by) % TABS.len()];
    }

    fn go(&mut self, key: KeyCode) {
        let count = self.count(self.tab);
        let last = count.saturating_sub(1);
        if self.tab == Tab::Logs {
            self.scroll = match key {
                KeyCode::Up => self.scroll + 1,
                KeyCode::Down => self.scroll.saturating_sub(1),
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
        self.modal = Some(Modal::Pick {
            title: self.chosen_name(),
            headings: &[],
            rows,
            at: 0,
            then: Box::new(move |index| steps.swap_remove(index)),
        });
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
                KeyCode::Enter if !value.trim().is_empty() => {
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
            Modal::Link { .. } => {
                if key.code == KeyCode::Esc {
                    self.modal = None;
                }
            }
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
            label: "Install",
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
            label: "Delete",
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

/// A search of the Hub, then its repository, file and projector, then
/// the plan that installs them.
fn search() -> Step {
    Step::Ask(Modal::Input {
        title: "Search the Hugging Face Hub".to_owned(),
        secret: false,
        value: String::new(),
        kind: Some(0),
        then: Box::new(|query, kind| {
            let task = models::TASKS[kind.unwrap_or_default()];
            ask(format!("Searching the Hub for {query}…"), async move {
                let hits = models::search_hub(&query, task).await?;
                if hits.is_empty() {
                    return Ok(Outcome::Said(format!(
                        "Nothing on the Hub matches {query}."
                    )));
                }
                Ok(Outcome::Ask(Modal::Pick {
                    title: format!("Which repository for {query}?"),
                    headings: &models::HIT_HEADINGS,
                    rows: hits.iter().map(models::hit_cells).collect(),
                    at: 0,
                    then: Box::new(move |index| files(text(&hits[index]["repo"]).to_owned())),
                }))
            })
        }),
    })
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
            then: Box::new(run("Approving the installation…", async move {
                plans::answer(&plan, "approve", "Approved").await
            })),
        }))
    })
}

fn build_actions(doc: &Value, row: &Value) -> Vec<Action> {
    let build = runtimes::name_of(row);
    let mut actions = Vec::new();
    if runtimes::installable(row) {
        let build = build.clone();
        actions.push(Action {
            key: 'i',
            label: "Install",
            step: run(format!("Starting {build}…"), async move {
                runtimes::fetch(&build).await
            }),
        });
    }
    if runtimes::idle(doc, row) {
        let chosen = row.clone();
        actions.push(Action {
            key: 's',
            label: "Run this build",
            step: run(format!("Switching to {build}…"), async move {
                runtimes::select(&chosen).await
            }),
        });
        let chosen = row.clone();
        actions.push(Action {
            key: 'd',
            label: "Delete",
            step: confirm(
                format!("Delete {build}?"),
                Vec::new(),
                run(format!("Deleting {build}…"), async move {
                    runtimes::remove(&chosen).await
                }),
            ),
        });
    }
    actions
}

fn plan_actions(plan: &Value) -> Vec<Action> {
    let decisions = [
        (
            'a',
            "Approve",
            "approve",
            "Approved",
            "Approving…",
            plans::OPEN,
        ),
        ('d', "Deny", "deny", "Denied", "Denying…", plans::ASKED),
        (
            'c',
            "Cancel",
            "cancel",
            "Cancelled",
            "Cancelling…",
            plans::LIVE,
        ),
    ];
    let mut actions: Vec<Action> = decisions
        .into_iter()
        .filter(|decision| plans::in_state(plan, decision.5))
        .map(|(key, label, decision, done, busy, _)| {
            let plan = plan.clone();
            Action {
                key,
                label,
                step: run(
                    busy,
                    async move { plans::answer(&plan, decision, done).await },
                ),
            }
        })
        .collect();
    if plans::in_state(plan, plans::OVER) {
        let plan = plan.clone();
        actions.push(Action {
            key: 'f',
            label: "Forget",
            step: run("Forgetting the plan…", async move {
                plans::forget(&plan).await
            }),
        });
    }
    actions
}

fn computer_actions(computer: &Computer) -> Vec<Action> {
    let mut actions = Vec::new();
    let answers = [
        (
            'a',
            "Allow",
            true,
            !computer.allowed && computer.knock.is_some(),
        ),
        ('r', "Refuse", false, computer.waiting()),
    ];
    for (key, label, allow, _) in answers.into_iter().filter(|answer| answer.3) {
        let id = computer.id.clone();
        actions.push(Action {
            key,
            label,
            step: run("Answering…", async move { peers::answer(&id, allow).await }),
        });
    }
    if computer.allowed {
        let id = computer.id.clone();
        actions.push(Action {
            key: 'v',
            label: "Revoke",
            step: run("Taking the allowance back…", async move {
                peers::revoke(&id).await
            }),
        });
    }
    actions
}

fn overview_actions(snapshot: &Snapshot, owned: bool) -> Vec<Action> {
    let mut actions = Vec::new();
    let link = &snapshot.account;
    if link["linked"].as_bool().unwrap_or_default() {
        actions.push(Action {
            key: 'u',
            label: "Unlink the account",
            step: confirm(
                "Unlink this computer from its account?",
                Vec::new(),
                run("Unlinking…", account::unlink()),
            ),
        });
    } else if let Some(url) = link["linking"].as_str() {
        actions.push(Action {
            key: 'l',
            label: "Show the link",
            step: Step::Ask(Modal::Link {
                url: url.to_owned(),
                opened: Instant::now(),
            }),
        });
    } else {
        actions.push(Action {
            key: 'l',
            label: "Link an account",
            step: ask("Starting the link…", async {
                let url = account::begin_link().await?;
                Ok(Outcome::Ask(Modal::Link {
                    url,
                    opened: Instant::now(),
                }))
            }),
        });
    }
    let held = huggingface::held(&snapshot.token);
    actions.push(Action {
        key: 't',
        label: if held {
            "Replace the Hugging Face token"
        } else {
            "Add a Hugging Face token"
        },
        step: Step::Ask(Modal::Input {
            title: "Paste a Hugging Face token".to_owned(),
            secret: true,
            value: String::new(),
            kind: None,
            then: Box::new(|token, _| {
                run("Storing the token…", async move {
                    huggingface::hold(&token).await
                })
            }),
        }),
    });
    if held {
        actions.push(Action {
            key: 'c',
            label: "Forget the token",
            step: run("Forgetting the token…", huggingface::forget()),
        });
    }
    actions.push(Action {
        key: 'x',
        label: "Stop the Server",
        step: confirm(
            "Stop the Server?",
            vec![cell(if owned {
                "This dashboard started it, so the dashboard closes with it."
            } else {
                "Apps here and on paired computers lose it until it starts again."
            })],
            run("Stopping the Server…", crate::cli::stop()),
        ),
    });
    actions
}
