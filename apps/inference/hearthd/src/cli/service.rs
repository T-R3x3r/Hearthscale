//! Starting the Server when its user signs in, through whatever the
//! platform uses to start a person's own programs: a systemd user unit, a
//! launchd agent, a Run entry in the user's registry hive. It is always the
//! user's own, never the machine's, because the Server reads that user's
//! models, keychain and data root.

use std::process::Command as Program;

use anyhow::{bail, Context, Result};
use clap::Subcommand;

use super::out;

#[derive(Subcommand)]
pub enum Command {
    /// Start the Server whenever you sign in.
    Install,
    /// Stop starting it.
    Uninstall,
    /// Whether it is set to start.
    Status,
}

pub fn run(command: Command) -> Result<()> {
    match command {
        Command::Install => {
            if hearthd::paths::in_client() {
                bail!(
                    "this hearthd is the one the Hearthscale app carries, and the app starts \
                     its Server itself. To start it when you sign in, turn on Launch at startup \
                     and Start Server automatically in the app's Settings > General."
                );
            }
            platform::install(&std::env::current_exe().context("finding this program")?)?;
            println!(
                "{} The Server starts when you sign in. {}",
                out::good("✓"),
                out::dim(platform::NOTE)
            );
            Ok(())
        }
        Command::Uninstall => {
            platform::uninstall()?;
            println!(
                "{} The Server no longer starts when you sign in.",
                out::good("✓")
            );
            Ok(())
        }
        Command::Status => {
            println!(
                "{}",
                if platform::installed() {
                    "The Server starts when you sign in."
                } else {
                    "The Server does not start when you sign in."
                }
            );
            Ok(())
        }
    }
}

/// One program run to completion, its own words carried into the error.
fn run_program(program: &str, argv: &[&str]) -> Result<String> {
    let output = Program::new(program)
        .args(argv)
        .output()
        .with_context(|| format!("running {program}"))?;
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_owned();
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_owned();
        bail!(
            "{program} {}: {}",
            argv.first().unwrap_or(&""),
            if stderr.is_empty() { stdout } else { stderr }
        );
    }
    Ok(stdout)
}

#[cfg(target_os = "linux")]
mod platform {
    use std::path::PathBuf;

    use super::*;

    pub const NOTE: &str =
        "Run `loginctl enable-linger $USER` to keep it running while you are logged out.";
    const UNIT: &str = "hearthd.service";

    fn unit_path() -> PathBuf {
        std::env::var("XDG_CONFIG_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|_| {
                PathBuf::from(std::env::var("HOME").expect("HOME is set")).join(".config")
            })
            .join("systemd/user")
            .join(UNIT)
    }

    pub fn install(exe: &std::path::Path) -> Result<()> {
        let path = unit_path();
        std::fs::create_dir_all(path.parent().expect("a unit sits in a directory"))?;
        std::fs::write(
            &path,
            format!(
                "[Unit]\n\
                 Description=Hearthscale Server\n\n\
                 [Service]\n\
                 Type=simple\n\
                 ExecStart=\"{}\" run\n\
                 Restart=on-failure\n\
                 RestartSec=5\n\n\
                 [Install]\n\
                 WantedBy=default.target\n",
                exe.display()
            ),
        )
        .with_context(|| format!("writing {}", path.display()))?;
        run_program("systemctl", &["--user", "daemon-reload"])?;
        run_program("systemctl", &["--user", "enable", "--now", UNIT])?;
        Ok(())
    }

    pub fn uninstall() -> Result<()> {
        run_program("systemctl", &["--user", "disable", "--now", UNIT])?;
        let path = unit_path();
        if path.exists() {
            std::fs::remove_file(&path).with_context(|| format!("removing {}", path.display()))?;
        }
        run_program("systemctl", &["--user", "daemon-reload"])?;
        Ok(())
    }

    pub fn installed() -> bool {
        unit_path().exists()
    }
}

#[cfg(target_os = "macos")]
mod platform {
    use std::path::PathBuf;

    use super::*;

    pub const NOTE: &str = "";
    const LABEL: &str = "com.hearthscale.server";

    fn plist_path() -> PathBuf {
        PathBuf::from(std::env::var("HOME").expect("HOME is set"))
            .join("Library/LaunchAgents")
            .join(format!("{LABEL}.plist"))
    }

    /// The launchd domain of the person running this: the agent is
    /// theirs, and so is the Server it starts.
    fn domain() -> Result<String> {
        Ok(format!("gui/{}", run_program("id", &["-u"])?))
    }

    pub fn install(exe: &std::path::Path) -> Result<()> {
        let path = plist_path();
        std::fs::create_dir_all(path.parent().expect("a plist sits in a directory"))?;
        std::fs::write(
            &path,
            format!(
                "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n\
                 <!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n\
                 <plist version=\"1.0\">\n<dict>\n\
                 \t<key>Label</key><string>{LABEL}</string>\n\
                 \t<key>ProgramArguments</key><array><string>{}</string><string>run</string></array>\n\
                 \t<key>RunAtLoad</key><true/>\n\
                 \t<key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>\n\
                 </dict>\n</plist>\n",
                exe.display()
            ),
        )
        .with_context(|| format!("writing {}", path.display()))?;
        let domain = domain()?;
        let service = format!("{domain}/{LABEL}");
        if run_program("launchctl", &["print", &service]).is_ok() {
            run_program("launchctl", &["bootout", &service])?;
        }
        run_program(
            "launchctl",
            &["bootstrap", &domain, &path.to_string_lossy()],
        )?;
        Ok(())
    }

    pub fn uninstall() -> Result<()> {
        run_program("launchctl", &["bootout", &format!("{}/{LABEL}", domain()?)])?;
        let path = plist_path();
        if path.exists() {
            std::fs::remove_file(&path).with_context(|| format!("removing {}", path.display()))?;
        }
        Ok(())
    }

    pub fn installed() -> bool {
        plist_path().exists()
    }
}

#[cfg(windows)]
mod platform {
    use super::*;

    pub const NOTE: &str = "It starts at your next sign-in.";
    const KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
    const VALUE: &str = "Hearthscale Server";

    /// The entry is the person's own, under their own registry hive: the
    /// Server reads their data root and their keychain, and a
    /// machine-wide service would run as an account that has neither.
    pub fn install(exe: &std::path::Path) -> Result<()> {
        run_program(
            "reg",
            &[
                "add",
                KEY,
                "/v",
                VALUE,
                "/t",
                "REG_SZ",
                "/d",
                &format!("\"{}\" run --hidden", exe.display()),
                "/f",
            ],
        )?;
        Ok(())
    }

    pub fn uninstall() -> Result<()> {
        run_program("reg", &["delete", KEY, "/v", VALUE, "/f"])?;
        Ok(())
    }

    pub fn installed() -> bool {
        run_program("reg", &["query", KEY, "/v", VALUE]).is_ok()
    }
}
