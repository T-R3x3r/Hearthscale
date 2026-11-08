//! `hearthscale serve`: the daemon in the foreground until Ctrl-C, a
//! termination signal or `POST /shutdown`.

use std::io::Write;
use std::process::ExitCode;

use toolkit::js;
use toolkit::paths::resolve;

use super::{Outcome, ServeArgs};
use crate::boot::{self, BootError};
use crate::paths::platform_data_root;

pub fn serve(args: ServeArgs) -> Outcome {
    let port = match args.port {
        None => 0,
        Some(text) => {
            let port = js::number(&text);
            if port.fract() != 0.0 || !(0.0..=65535.0).contains(&port) {
                return Err(format!("--port {text} is not a port"));
            }
            port as u16
        }
    };
    let data_root = match args.data_root {
        Some(dir) => resolve(&dir),
        None => platform_data_root()?,
    };
    let runtime = tokio::runtime::Runtime::new().map_err(|e| e.to_string())?;
    runtime.block_on(async move {
        let mut daemon = match boot::start(&data_root, port, args.dev).await {
            Ok(daemon) => daemon,
            Err(BootError::Busy(holder)) => {
                eprintln!("refused: {holder}");
                return Ok(ExitCode::FAILURE);
            }
            Err(BootError::Failed(message)) => return Err(message),
        };
        println!("hearthp listening on 127.0.0.1:{}", daemon.port);
        println!("data root {}", daemon.data_root.display());
        tokio::select! {
            _ = tokio::signal::ctrl_c() => println!("closing"),
            _ = terminated() => println!("closing"),
            _ = daemon.shutdown.recv() => {}
        }
        daemon.close().await;
        let _ = std::io::stdout().flush();
        std::process::exit(0);
    })
}

/// The termination signal a session or a service manager sends at logout or
/// shutdown, which ends the daemon as Ctrl-C does.
#[cfg(unix)]
async fn terminated() {
    match tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()) {
        Ok(mut signal) => {
            signal.recv().await;
        }
        Err(_) => std::future::pending().await,
    }
}

/// A termination signal exists only on Unix.
#[cfg(not(unix))]
async fn terminated() {
    std::future::pending().await
}
