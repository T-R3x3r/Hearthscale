//! The data root's format, `<data>/format.json`: `{ api }`. An empty folder
//! is initialised; a folder with files and no matching format is refused
//! with the path and the reason, because the daemon migrates nothing.

use std::fs;
use std::path::Path;

use serde_json::Value;

/// The layout of the files in a data root, held under the key `api`. It is
/// its own number, apart from the session API's major, and changes only
/// when this daemon can no longer read a data root of the number before.
const DATA_FORMAT: u64 = 3;

/// Initialises an empty data root or checks an existing one; refuses with
/// the reason when the folder holds another format.
pub fn ensure_format(data_root: &Path) -> Result<(), String> {
    let file = data_root.join("format.json");
    let empty = fs::read_dir(data_root)
        .map_err(|e| e.to_string())?
        .next()
        .is_none();
    if empty {
        return fs::write(&file, format!("{{\n  \"api\": {DATA_FORMAT}\n}}\n"))
            .map_err(|e| e.to_string());
    }
    let shown = data_root.display();
    let format: Value = fs::read_to_string(&file)
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .ok_or_else(|| {
            format!(
                "{shown} holds files but no readable format.json: it is the data of an earlier Hearthscale or of another program. Move the folder to another place or delete it, then start Hearthscale again."
            )
        })?;
    let api = format.get("api");
    if api.and_then(Value::as_f64) != Some(DATA_FORMAT as f64) {
        let named = match api {
            None => "undefined".to_string(),
            Some(Value::String(s)) => s.clone(),
            Some(other) => other.to_string(),
        };
        return Err(format!(
            "{shown} is a data root of format {named}, and this daemon reads format {DATA_FORMAT}. Nothing is migrated: move the folder to another place or delete it, then start Hearthscale again."
        ));
    }
    Ok(())
}
