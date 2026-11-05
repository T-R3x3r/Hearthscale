use anyhow::Result;
use hearthd::state::Restart;

mod cli;

fn main() -> Result<()> {
    if std::env::args_os()
        .nth(1)
        .is_some_and(|first| first == hearthd::transcribe_host::COMMAND)
    {
        std::process::exit(hearthd::transcribe_host::main());
    }
    hearthd::paths::ensure_dirs()?;
    loop {
        let runtime = tokio::runtime::Runtime::new()?;
        let restart = runtime.block_on(cli::run())?;
        drop(runtime);
        match restart {
            Some(Restart::Again) => {}
            Some(Restart::Program(exe)) => return hearthd::server_update::restart(&exe),
            None => return Ok(()),
        }
    }
}
