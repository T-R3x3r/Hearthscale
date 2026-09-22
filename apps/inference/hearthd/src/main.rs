use anyhow::Result;

mod cli;

#[tokio::main]
async fn main() -> Result<()> {
    hearthd::paths::ensure_dirs()?;
    cli::run().await
}
