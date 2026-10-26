//! Writes the contract's JSON Schema documents into the folder given as
//! the first argument: `contract.schema.json`, every type of the contract
//! once; `app.schema.json`, the manifest's schema as the site publishes
//! it; and `market.components.json`, the Marketplace entry's schemas as
//! the api's OpenAPI document serves them. Beside them `names.json` holds
//! the names the platform and its clients agree on.

use std::fs;
use std::path::PathBuf;
use std::process::ExitCode;

use serde::Serialize;

fn write(file: PathBuf, value: &impl Serialize) -> Result<(), String> {
    let text = serde_json::to_string_pretty(value).map_err(|e| e.to_string())? + "\n";
    fs::write(&file, text).map_err(|e| format!("{}: {e}", file.display()))
}

fn main() -> ExitCode {
    let Some(out) = std::env::args().nth(1).map(PathBuf::from) else {
        eprintln!("usage: emit <folder>");
        return ExitCode::FAILURE;
    };
    let written = fs::create_dir_all(&out)
        .map_err(|e| format!("{}: {e}", out.display()))
        .and_then(|()| contract::schema::document())
        .and_then(|document| write(out.join("contract.schema.json"), &document))
        .and_then(|()| {
            write(
                out.join("app.schema.json"),
                &contract::schema::published_manifest(),
            )
        })
        .and_then(|()| {
            write(
                out.join("market.components.json"),
                &contract::schema::market_components(),
            )
        })
        .and_then(|()| write(out.join("names.json"), &contract::names::all()));
    match written {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("{e}");
            ExitCode::FAILURE
        }
    }
}
