//! An app's own SQLite database, `app-data/<id>/db.sqlite`, which its
//! backend and its views reach alike: tables, indexes, full-text search
//! with FTS5 and JSON functions. Each request opens the file, runs and
//! closes it, so a removed app leaves no file held open. The database
//! reaches no other file: no other database attaches, and no pragma names
//! a folder. A request ends when its signal is cancelled. Requests that
//! meet wait for each other up to `BUSY_WAIT`, and one that waits longer
//! fails in words that name the wait.

use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use contract::db::{DbChange, DbParams, DbStatement, DbValue};
use indexmap::IndexMap;
use rusqlite::hooks::{AuthAction, AuthContext, Authorization};
use rusqlite::limits::Limit;
use rusqlite::types::{Value as Sql, ValueRef};
use rusqlite::{Connection, OpenFlags, Statement, TransactionBehavior};
use tokio_util::sync::CancellationToken;
use toolkit::paths::is_within;

/// One row, by column name.
pub type Row = IndexMap<String, DbValue>;

/// How long a request waits for another one that writes.
const BUSY_WAIT: Duration = Duration::from_secs(5);
/// The pause between two tries of a step SQLite refuses at once while
/// another request holds the database.
const BUSY_RETRY: Duration = Duration::from_millis(5);
/// The virtual machine steps between two looks at the request's signal.
const SIGNAL_STEPS: i32 = 10_000;

/// The pragmas that name a folder, which no app sets.
const FOLDER_PRAGMAS: [&str; 2] = ["temp_store_directory", "data_store_directory"];

/// The database file of the app whose data folder is `data`.
fn file_of(data: &Path) -> PathBuf {
    data.join("db.sqlite")
}

/// The files SQLite writes beside the database.
const SIDE_FILES: [&str; 3] = ["-wal", "-shm", "-journal"];

fn open(data: &Path, signal: &CancellationToken) -> Result<Connection, String> {
    std::fs::create_dir_all(data).map_err(|e| format!("{}: {e}", data.display()))?;
    let file = file_of(data);
    let sides = SIDE_FILES.map(|side| PathBuf::from(format!("{}{side}", file.display())));
    if let Some(outside) = std::iter::once(&file)
        .chain(&sides)
        .find(|f| !is_within(f, data))
    {
        return Err(format!(
            "{} leads outside the app's data folder",
            outside.display()
        ));
    }
    let db = Connection::open_with_flags(
        &file,
        OpenFlags::SQLITE_OPEN_READ_WRITE
            | OpenFlags::SQLITE_OPEN_CREATE
            | OpenFlags::SQLITE_OPEN_NO_MUTEX,
    )
    .map_err(words)?;
    db.set_limit(Limit::SQLITE_LIMIT_ATTACHED, 0)
        .map_err(words)?;
    db.authorizer(Some(|context: AuthContext<'_>| match context.action {
        AuthAction::Attach { .. } | AuthAction::Detach { .. } => Authorization::Deny,
        AuthAction::Pragma { pragma_name, .. }
            if FOLDER_PRAGMAS.contains(&pragma_name.to_ascii_lowercase().as_str()) =>
        {
            Authorization::Deny
        }
        _ => Authorization::Allow,
    }))
    .map_err(words)?;
    let watched = signal.clone();
    db.progress_handler(SIGNAL_STEPS, Some(move || watched.is_cancelled()))
        .map_err(words)?;
    db.busy_timeout(BUSY_WAIT).map_err(words)?;
    wal(&db, signal)?;
    db.execute_batch("PRAGMA foreign_keys = ON;")
        .map_err(words)?;
    Ok(db)
}

/// Whether SQLite refused a step because another request holds the
/// database.
fn busy(error: &rusqlite::Error) -> bool {
    matches!(error, rusqlite::Error::SqliteFailure(failure, _) if failure.extended_code == rusqlite::ffi::SQLITE_BUSY)
}

/// A failure of the database in words; a wait that outlasted `BUSY_WAIT`
/// names it.
fn words(error: rusqlite::Error) -> String {
    if busy(&error) {
        format!(
            "the database stayed busy for {} s: another request of the app held it that long",
            BUSY_WAIT.as_secs()
        )
    } else {
        error.to_string()
    }
}

/// Puts the database in WAL mode. Two requests that switch a new database
/// at once meet in a lock SQLite refuses at once rather than wait for, so
/// the switch is tried again, within `BUSY_WAIT`, until it holds: the
/// other request's switch has landed by then.
fn wal(db: &Connection, signal: &CancellationToken) -> Result<(), String> {
    let end = Instant::now() + BUSY_WAIT;
    loop {
        match db.execute_batch("PRAGMA journal_mode = WAL;") {
            Ok(()) => return Ok(()),
            Err(e) if busy(&e) && Instant::now() < end && !signal.is_cancelled() => {
                std::thread::sleep(BUSY_RETRY);
            }
            Err(e) => return Err(words(e)),
        }
    }
}

/// A value as SQLite stores it.
fn sql_of(value: &DbValue) -> Result<Sql, String> {
    Ok(match value {
        DbValue::Null => Sql::Null,
        DbValue::Bool(b) => Sql::Integer(i64::from(*b)),
        DbValue::Integer(i) => Sql::Integer(*i),
        DbValue::Real(f) => Sql::Real(*f),
        DbValue::Text(s) => Sql::Text(s.clone()),
        DbValue::Bytes { bytes } => Sql::Blob(
            STANDARD
                .decode(bytes)
                .map_err(|_| "\"$bytes\" is base64".to_string())?,
        ),
    })
}

/// A value SQLite read.
fn value_of(value: ValueRef<'_>) -> DbValue {
    match value {
        ValueRef::Null => DbValue::Null,
        ValueRef::Integer(i) => DbValue::Integer(i),
        ValueRef::Real(f) => DbValue::Real(f),
        ValueRef::Text(t) => DbValue::Text(String::from_utf8_lossy(t).into_owned()),
        ValueRef::Blob(b) => DbValue::Bytes {
            bytes: STANDARD.encode(b),
        },
    }
}

/// Binds a statement's parameters: in order, or by name.
fn bind(statement: &mut Statement<'_>, params: Option<&DbParams>) -> Result<(), String> {
    match params {
        None => Ok(()),
        Some(DbParams::Ordered(values)) => {
            for (at, value) in values.iter().enumerate() {
                statement
                    .raw_bind_parameter(at + 1, sql_of(value)?)
                    .map_err(words)?;
            }
            Ok(())
        }
        Some(DbParams::Named(named)) => {
            for (name, value) in named {
                let at = [":", "@", "$"]
                    .iter()
                    .find_map(|sign| {
                        statement
                            .parameter_index(&format!("{sign}{name}"))
                            .ok()
                            .flatten()
                    })
                    .ok_or_else(|| format!("the statement has no parameter {name}"))?;
                statement
                    .raw_bind_parameter(at, sql_of(value)?)
                    .map_err(words)?;
            }
            Ok(())
        }
    }
}

/// Runs one statement and answers its rows.
fn rows(db: &Connection, sql: &str, params: Option<&DbParams>) -> Result<Vec<Row>, String> {
    let mut statement = db.prepare(sql).map_err(words)?;
    bind(&mut statement, params)?;
    let names: Vec<String> = statement
        .column_names()
        .into_iter()
        .map(str::to_string)
        .collect();
    let mut rows = statement.raw_query();
    let mut answer = Vec::new();
    while let Some(row) = rows.next().map_err(words)? {
        let mut object = Row::new();
        for (at, name) in names.iter().enumerate() {
            object.insert(name.clone(), value_of(row.get_ref(at).map_err(words)?));
        }
        answer.push(object);
    }
    Ok(answer)
}

fn changed(db: &Connection) -> DbChange {
    DbChange {
        changes: db.changes(),
        last_insert_rowid: db.last_insert_rowid(),
    }
}

/// Runs one statement and answers what it changed.
fn run(db: &Connection, sql: &str, params: Option<&DbParams>) -> Result<DbChange, String> {
    let mut statement = db.prepare(sql).map_err(words)?;
    bind(&mut statement, params)?;
    let mut rows = statement.raw_query();
    while rows.next().map_err(words)?.is_some() {}
    drop(rows);
    Ok(changed(db))
}

/// The rows one statement answers.
pub fn query(
    data: &Path,
    sql: &str,
    params: Option<&DbParams>,
    signal: &CancellationToken,
) -> Result<Vec<Row>, String> {
    rows(&open(data, signal)?, sql, params)
}

/// Runs one statement with its parameters, or, with none, every statement
/// of the text, as a schema is written; answers what the last one changed.
pub fn exec(
    data: &Path,
    sql: &str,
    params: Option<&DbParams>,
    signal: &CancellationToken,
) -> Result<DbChange, String> {
    let db = open(data, signal)?;
    match params {
        Some(params) => run(&db, sql, Some(params)),
        None => {
            db.execute_batch(sql).map_err(words)?;
            Ok(changed(&db))
        }
    }
}

/// Runs statements in one transaction: all of them change the database
/// or none does. The transaction takes the write lock as it begins, so
/// another request's write never ends it half way. Answers what each
/// changed.
pub fn batch(
    data: &Path,
    statements: &[DbStatement],
    signal: &CancellationToken,
) -> Result<Vec<DbChange>, String> {
    let mut db = open(data, signal)?;
    let transaction = db
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(words)?;
    let changes = statements
        .iter()
        .map(|s| run(&transaction, &s.sql, s.params.as_ref()))
        .collect::<Result<Vec<_>, _>>()?;
    transaction.commit().map_err(words)?;
    Ok(changes)
}

/// One request by its name, `query`, `exec` or `batch`, its arguments as
/// they arrived; answers the rows, a change, or the changes, as JSON.
pub fn request(
    data: &Path,
    op: &str,
    arguments: &serde_json::Value,
    signal: &CancellationToken,
) -> Result<serde_json::Value, String> {
    let field = |name: &str| arguments.get(name).cloned().unwrap_or_default();
    let sql = || {
        arguments
            .get("sql")
            .and_then(serde_json::Value::as_str)
            .ok_or_else(|| "\"sql\" is a string".to_string())
    };
    let params: Option<DbParams> =
        serde_json::from_value(field("params")).map_err(|e| format!("\"params\": {e}"))?;
    let answer = match op {
        "query" => serde_json::to_value(query(data, sql()?, params.as_ref(), signal)?),
        "exec" => serde_json::to_value(exec(data, sql()?, params.as_ref(), signal)?),
        "batch" => {
            let statements: Vec<DbStatement> = serde_json::from_value(field("statements"))
                .map_err(|e| format!("\"statements\": {e}"))?;
            serde_json::to_value(batch(data, &statements, signal)?)
        }
        other => return Err(format!("the database has no request {other}")),
    };
    answer.map_err(|e| e.to_string())
}
