//! Budgets: the limits of a turn, and the room running requests reserve
//! under them. A turn runs under the budget its agent declares, read when
//! the turn starts, and everything its session's tree spends from that
//! start on counts against it: the turn's requests, the calls' bodies, the
//! descriptions of its pictures, its compaction, and its helpers' work; an
//! Auto review is not charged. A request charged to a helper counts
//! against the helper's own turn and against the newest turn of the
//! session that started it. A request reserves its input estimate plus
//! its longest reply before it starts and one round when it is a loop
//! request; concurrent requests wait on each other's reservations rather
//! than overspend; a settled request replaces its reservation with what
//! the runtime reported. A turn's own limits hold none of its requests
//! until its session records one, also when the first is sent again after
//! the model's window overflowed; the limits of the turns above it always
//! hold.
//!
//! The turns and the reservations live in memory. After a restart a
//! resumed turn counts from the resume, a helper whose parent has run no
//! turn since then is held to its own limits only, and a reservation lost
//! to a crash charges nothing.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use ports::CancellationToken;
use ports::contract::app::Budget;
use ports::contract::harness::{Spending, SpentTokens, TurnBudget};
use ports::contract::session::BudgetWhat;
use ports::sessions::SessionLog;
use tokio::sync::Notify;

/// The room one request holds while it runs.
pub struct Reservation {
    id: u64,
}

struct Held {
    id: u64,
    session: String,
    tokens: u64,
    rounds: u64,
}

/// A session's newest turn: its limits, what its tree had spent when it
/// started, and the requests the session itself had recorded then.
struct Turn {
    budget: Budget,
    start: SpentTokens,
    recorded: u64,
}

#[derive(Default)]
struct State {
    next: u64,
    reservations: Vec<Held>,
    turns: HashMap<String, Turn>,
}

pub struct Budgets {
    sessions: Arc<dyn SessionLog>,
    state: Mutex<State>,
    settled: Notify,
}

impl Budgets {
    pub fn new(sessions: Arc<dyn SessionLog>) -> Budgets {
        Budgets {
            sessions,
            state: Mutex::new(State::default()),
            settled: Notify::new(),
        }
    }

    fn held(&self) -> std::sync::MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// The session, its parent, and so on up to the root.
    pub(crate) fn lineage(&self, session: &str) -> Vec<String> {
        let mut out: Vec<String> = Vec::new();
        let mut cursor = Some(session.to_string());
        while let Some(id) = cursor {
            out.push(id.clone());
            cursor = self
                .sessions
                .summary(&id)
                .ok()
                .flatten()
                .and_then(|s| s.spawned_by);
            if cursor.as_ref().is_some_and(|c| out.contains(c)) {
                break;
            }
        }
        out
    }

    /// Every session under one, itself included.
    fn tree(&self, session: &str) -> Vec<String> {
        let mut ids = vec![session.to_string()];
        ids.extend(
            self.sessions
                .helpers(session)
                .unwrap_or_default()
                .into_iter()
                .map(|s| s.id),
        );
        ids
    }

    fn spent_of(&self, session: &str) -> SpentTokens {
        let mut spent = SpentTokens::default();
        for id in self.tree(session) {
            if let Ok(Some(summary)) = self.sessions.summary(&id) {
                spent.tokens += summary.spent.tokens;
                spent.rounds += summary.spent.rounds;
            }
        }
        spent
    }

    /// The requests one session has recorded, by the log.
    fn recorded_of(&self, session: &str) -> u64 {
        self.sessions
            .summary(session)
            .ok()
            .flatten()
            .map_or(0, |s| s.spent.rounds)
    }

    /// Starts a session's turn under its agent's budget: what the
    /// session's tree spends from here on counts against it.
    pub fn begin(&self, session: &str, budget: Budget) {
        let turn = Turn {
            budget,
            start: self.spent_of(session),
            recorded: self.recorded_of(session),
        };
        self.held().turns.insert(session.to_string(), turn);
    }

    /// Each limit of a session's turn with what its tree spent of it since
    /// the turn began; none where no turn was begun or it sets no limit.
    pub fn of(&self, session: &str) -> Option<TurnBudget> {
        let (budget, start) = self
            .held()
            .turns
            .get(session)
            .map(|t| (t.budget.clone(), t.start))?;
        if budget.tokens.is_none() && budget.rounds.is_none() {
            return None;
        }
        let now = self.spent_of(session);
        Some(TurnBudget {
            tokens: budget.tokens.map(|limit| Spending {
                spent: now.tokens.saturating_sub(start.tokens),
                limit,
            }),
            rounds: budget.rounds.map(|limit| Spending {
                spent: now.rounds.saturating_sub(start.rounds),
                limit,
            }),
        })
    }

    /// Drops the turn held for a deleted session.
    pub fn forget(&self, session: &str) {
        self.held().turns.remove(session);
    }

    /// Reserves room for a request under the turn of the session and of
    /// each ancestor, waiting while other reservations hold the room, and
    /// answers the reservation; or answers what ran out when a turn's limit
    /// cannot hold the request even with every reservation released. The
    /// session's own turn holds its requests once the session has recorded
    /// one. The signal ends the wait.
    pub async fn reserve(
        &self,
        session: &str,
        tokens: u64,
        rounds: u64,
        signal: &CancellationToken,
    ) -> Result<Reservation, BudgetWhat> {
        loop {
            let settled = self.settled.notified();
            tokio::pin!(settled);
            settled.as_mut().enable();
            let lineage = self.lineage(session);
            let mut wait = false;
            for id in &lineage {
                let limits = self
                    .held()
                    .turns
                    .get(id)
                    .map(|t| (t.budget.clone(), t.start, t.recorded));
                let Some((budget, start, recorded)) = limits else {
                    continue;
                };
                if id == session && self.recorded_of(id) == recorded {
                    continue;
                }
                let now = self.spent_of(id);
                let spent_tokens = now.tokens.saturating_sub(start.tokens);
                let spent_rounds = now.rounds.saturating_sub(start.rounds);
                let tree = self.tree(id);
                let (reserved_tokens, reserved_rounds) = self
                    .held()
                    .reservations
                    .iter()
                    .filter(|r| tree.contains(&r.session))
                    .fold((0, 0), |(t, r), h| (t + h.tokens, r + h.rounds));
                if let Some(limit) = budget.rounds {
                    if spent_rounds + rounds > limit {
                        return Err(BudgetWhat::Rounds);
                    }
                    if spent_rounds + reserved_rounds + rounds > limit {
                        wait = true;
                    }
                }
                if let Some(limit) = budget.tokens {
                    if spent_tokens + tokens > limit {
                        return Err(BudgetWhat::Tokens);
                    }
                    if spent_tokens + reserved_tokens + tokens > limit {
                        wait = true;
                    }
                }
            }
            if !wait {
                let mut state = self.held();
                state.next += 1;
                let id = state.next;
                state.reservations.push(Held {
                    id,
                    session: session.to_string(),
                    tokens,
                    rounds,
                });
                return Ok(Reservation { id });
            }
            if signal.is_cancelled() {
                return Err(BudgetWhat::Tokens);
            }
            tokio::select! {
                _ = settled => {}
                _ = signal.cancelled() => {}
            }
        }
    }

    /// Releases a reservation; what the request cost is in the log by now.
    pub fn settle(&self, reservation: Reservation) {
        self.held().reservations.retain(|r| r.id != reservation.id);
        self.settled.notify_waiters();
    }
}
