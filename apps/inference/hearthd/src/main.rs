use anyhow::Result;

mod cli;

fn main() -> Result<()> {
    hearthd::paths::ensure_dirs()?;
    let runtime = tokio::runtime::Runtime::new()?;
    let restart = runtime.block_on(cli::run())?;
    drop(runtime);
    match restart {
        Some(exe) => hearthd::server_update::restart(&exe),
        None => Ok(()),
    }
}
