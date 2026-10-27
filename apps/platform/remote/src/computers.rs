//! A list of computers kept in a file of the data root: the computers
//! paired to drive this one, or the computers this one drives.

use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use contract::remote::PairedComputer;
use toolkit::files::atomic_write;
use toolkit::locked;

/// The computer a word names among `computers`: by its endpoint id, the
/// first characters of it, or its name. None when it names none; a word
/// that names more than one is refused, in words.
pub fn named(computers: &[PairedComputer], word: &str) -> Result<Option<PairedComputer>, String> {
    let mut matching = computers
        .iter()
        .filter(|c| c.endpoint_id.starts_with(word) || c.name == word);
    match (matching.next(), matching.next()) {
        (None, _) => Ok(None),
        (Some(one), None) => Ok(Some(one.clone())),
        (Some(_), Some(_)) => Err(format!(
            "{word} is not unique: it names more than one paired computer"
        )),
    }
}

/// The one computer a word names among `computers`, or the reason in
/// words.
pub fn one_named(computers: &[PairedComputer], word: &str) -> Result<PairedComputer, String> {
    named(computers, word)?.ok_or_else(|| format!("no paired computer is called {word}"))
}

pub struct Computers {
    file: PathBuf,
    list: Mutex<Vec<PairedComputer>>,
    /// Why the file did not read.
    unread: Option<String>,
}

impl Computers {
    /// The computers the file holds, none before the first pairing; a file
    /// that does not read holds none, the words say why, and the list
    /// refuses every change, so the file keeps the computers it holds.
    pub(crate) fn load(file: PathBuf) -> (Computers, Option<String>) {
        let (list, problem) = match fs::read(&file) {
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => (Vec::new(), None),
            Err(e) => (Vec::new(), Some(e.to_string())),
            Ok(bytes) => match serde_json::from_slice(&bytes) {
                Ok(list) => (list, None),
                Err(e) => (Vec::new(), Some(e.to_string())),
            },
        };
        let problem = problem.map(|why| format!("{} did not read: {why}", file.display()));
        let computers = Computers {
            file,
            list: Mutex::new(list),
            unread: problem.clone(),
        };
        (computers, problem)
    }

    pub fn all(&self) -> Vec<PairedComputer> {
        locked(&self.list).clone()
    }

    pub fn holds(&self, endpoint_id: &str) -> bool {
        locked(&self.list)
            .iter()
            .any(|c| c.endpoint_id == endpoint_id)
    }

    /// The one computer a word names, as `one_named` finds it.
    pub fn find(&self, word: &str) -> Result<PairedComputer, String> {
        one_named(&locked(&self.list), word)
    }

    /// Keeps a computer, in place of one with the same endpoint id.
    pub fn keep(&self, computer: PairedComputer) -> Result<(), String> {
        self.loaded()?;
        let mut list = locked(&self.list);
        list.retain(|c| c.endpoint_id != computer.endpoint_id);
        list.push(computer);
        self.write(&list)
    }

    /// Forgets a computer; false when the list did not hold it.
    pub fn forget(&self, endpoint_id: &str) -> Result<bool, String> {
        self.loaded()?;
        let mut list = locked(&self.list);
        let before = list.len();
        list.retain(|c| c.endpoint_id != endpoint_id);
        if list.len() == before {
            return Ok(false);
        }
        self.write(&list).map(|()| true)
    }

    fn loaded(&self) -> Result<(), String> {
        match &self.unread {
            Some(problem) => Err(format!("{problem}; the list is not changed")),
            None => Ok(()),
        }
    }

    fn write(&self, list: &[PairedComputer]) -> Result<(), String> {
        let json = serde_json::to_vec_pretty(list).map_err(|e| e.to_string())?;
        atomic_write(&self.file, &json)
            .map_err(|e| format!("{} was not written: {e}", self.file.display()))
    }
}
