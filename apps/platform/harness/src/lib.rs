//! The agent harness: one session's turn from the message that starts it
//! to its end, the one path every tool call takes with its consent check,
//! compaction, skills, memory, helpers, budgets and the core tools. It
//! sees the platform only through the ports.

mod app_skills;
mod budget;
mod compaction;
mod dispatch;
mod figures;
mod helpers;
mod memory;
mod processes;
mod programs;
mod projection;
mod prompt;
mod recovery;
mod repair;
mod roots;
mod size;
mod skills;
mod titles;
mod tools;
mod turn;
mod view;

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex, Weak};

use ports::Ports;
use ports::contract::events::PlatformEvent;
use ports::contract::session::{Entry, EntryBody};

pub use crate::app_skills::AppSkills;
pub use crate::dispatch::{CallSession, Invocation, Settled};
pub use crate::memory::Memory;
pub use crate::roots::{
    Roots, file_handle, file_root, folder_handle, folder_root, is_absolute, project_root,
    resolve_in, writable_holder,
};
pub use crate::skills::{SkillOrigin, SkillSwitches, merge_skills, scan_skills};
pub use crate::turn::Posted;

use crate::budget::Budgets;
use crate::compaction::Compaction;
use crate::dispatch::Calls;
use crate::processes::Processes;
use crate::programs::Programs;
use crate::titles::Titles;
use crate::turn::Turns;

/// What the platform gives the harness beside the ports.
pub struct Config {
    /// The platform's data root: the workspaces, the person's prompt and
    /// skills folders, the memory stores and the commands' captures.
    pub data_root: PathBuf,
    /// The folders no tool reads or walks.
    pub deny_read: Vec<PathBuf>,
    /// This daemon's boot, named as the executor of every call it runs.
    pub instance_id: String,
    /// The skills the apps add while they run.
    pub app_skills: Arc<AppSkills>,
}

pub struct Harness {
    ports: Ports,
    config: Config,
    me: Weak<Harness>,
    roots: Roots,
    memory: Memory,
    switches: SkillSwitches,
    budgets: Budgets,
    compaction: Compaction,
    processes: Processes,
    programs: Programs,
    titles: Titles,
    turns: Mutex<Turns>,
    accepting: AtomicBool,
    calls: Calls,
    /// Held while a tree entry takes the session's leaf as its parent, so
    /// concurrent results each take the leaf the previous one left.
    tree: Mutex<HashMap<String, Arc<Mutex<()>>>>,
}

impl Harness {
    /// Reads the memory settings and the skill switches; a file that does
    /// not parse fails the start with its path.
    pub fn start(ports: Ports, config: Config) -> Result<Arc<Harness>, String> {
        let memory = Memory::load(config.data_root.clone(), ports.outlet.clone())?;
        let switches = SkillSwitches::load(config.data_root.join("skills.json"))?;
        Ok(Arc::new_cyclic(|me| Harness {
            roots: Roots::new(config.data_root.clone()),
            budgets: Budgets::new(ports.sessions.clone()),
            compaction: Compaction::default(),
            processes: Processes::new(config.data_root.join("processes")),
            programs: Programs::default(),
            titles: Titles::default(),
            turns: Mutex::new(Turns::default()),
            accepting: AtomicBool::new(true),
            calls: Calls::default(),
            tree: Mutex::new(HashMap::new()),
            memory,
            switches,
            ports,
            config,
            me: me.clone(),
        }))
    }

    pub fn memory(&self) -> &Memory {
        &self.memory
    }

    pub fn skill_switches(&self) -> &SkillSwitches {
        &self.switches
    }

    pub fn app_skills(&self) -> &AppSkills {
        &self.config.app_skills
    }

    fn this(&self) -> Arc<Harness> {
        self.me
            .upgrade()
            .expect("the harness outlives its own calls")
    }

    /// Tells the attached windows about an entry; a finished turn names
    /// its untitled session.
    fn emit_entry(&self, entry: Entry) {
        if let EntryBody::TurnFinished { .. } = entry.body {
            let session = entry.session.clone();
            let harness = self.this();
            tokio::spawn(async move { harness.name_session(&session).await });
        }
        self.ports.outlet.emit(PlatformEvent::Entry {
            entry: Box::new(entry),
        });
    }

    /// The lock a session's tree appends take.
    fn tree_lock(&self, session: &str) -> Arc<Mutex<()>> {
        self.tree
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .entry(session.to_string())
            .or_default()
            .clone()
    }

    /// Drops a session's tree lock while no append holds it; the next
    /// append makes it again.
    fn release_tree_lock(&self, session: &str) {
        let mut tree = self.tree.lock().unwrap_or_else(|e| e.into_inner());
        if tree
            .get(session)
            .is_some_and(|lock| Arc::strong_count(lock) == 1)
        {
            tree.remove(session);
        }
    }

    fn log(&self, source: &str, level: ports::LogLevel, message: &str) {
        self.ports.log.write(source, level, message);
    }
}
