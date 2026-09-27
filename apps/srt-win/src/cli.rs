// Derived from srt-win of Anthropic's sandbox-runtime,
// Copyright 2025 Anthropic, licensed under Apache-2.0; modified for Hearthscale.

//! `srt-win` CLI dispatch — exposed as a library entry point so
//! `main.rs` can be a one-line shim over [`run_from_args`].
//!
//! Subcommands:
//!   install | uninstall  — provision/remove the group, the host
//!                           account and the eight-account pool, the
//!                           per-account credentials, the WFP fence
//!                           and the ambient denies (one UAC prompt)
//!   status               — one JSON line: accounts, wfp, ambient,
//!                           proxyPortRange
//!   wfp    verify        — behavioral egress probe (runs as the host
//!                           account)
//!   acl    recover       — crash recovery: sweep orphaned per-exec
//!                           ACEs, per trustee SID
//!   exec   --account NAME … -- <target> [args…]
//!                        — lease/stamp/spawn one run under one account
//!
//! `status` writes one line of JSON to stdout and exits 0. Mutating
//! subcommands require elevation and write progress to stderr. `exec`
//! propagates the child's exit code.
//!
//! Several arms call `std::process::exit` directly (exec's child
//! propagation, install's structured exit codes, self-elevate's
//! cancel path). [`run_from_args`] therefore returns the exit code
//! only for the fall-through (`Ok` → 0, `Err` → 1) cases.

use crate as srt_win;

use clap::{Parser, Subcommand};
use std::ffi::OsString;

/// Library entry point for the `srt-win` CLI. Parses `args` (with
/// `args[0]` as the binary name), runs the matching subcommand, and
/// returns the process exit code for the fall-through paths.
pub fn run_from_args<I, T>(args: I) -> i32
where
    I: IntoIterator<Item = T>,
    T: Into<OsString>,
{
    let args: Vec<OsString> = args.into_iter().map(Into::into).collect();
    match run(Cli::parse_from(&args), &args) {
        Ok(()) => 0,
        Err(e) => {
            eprintln!("srt-win: error: {e:#}");
            1
        }
    }
}

#[derive(Parser)]
#[command(name = "srt-win", version, about)]
struct Cli {
    #[command(subcommand)]
    cmd: Cmd,
}

#[derive(Subcommand)]
enum Cmd {
    /// Provision the group, the host account, the eight-account pool,
    /// the per-account credentials, the WFP fence and the ambient
    /// write-denies — in one elevated step.
    ///
    /// Self-elevates via UAC if not already admin (one prompt).
    /// Idempotent — re-running rotates passwords and converges.
    ///
    /// Exit codes:
    ///   0  — installed (or already complete with the same
    ///        port-range; no changes)
    ///   10 — UAC prompt cancelled by the user
    ///   12 — WFP filter install failed
    ///   13 — already installed with a DIFFERENT port-range; pass
    ///        `--force` to replace
    ///   14 — account provisioning failed
    ///   17 — ambient write-deny stamps failed
    ///   1  — other error
    Install {
        /// Loopback port range (`LOW-HIGH`, default 60280-60299).
        #[arg(long, value_name = "LOW-HIGH")]
        proxy_port_range: Option<String>,
        /// Replace an existing install whose port-range differs
        /// (otherwise exits 13).
        #[arg(long)]
        force: bool,
    },
    /// Remove the WFP filters, the ambient denies, the nine accounts
    /// and their profiles, the group, and the registry key.
    /// Self-elevates via UAC if not already admin.
    Uninstall,
    /// Print one line of JSON: `{accounts: {provisioned, host, pool},
    /// wfp, ambient, proxyPortRange}`. Exit 0.
    Status,
    /// Inspect the WFP fence.
    Wfp {
        #[command(subcommand)]
        sub: WfpCmd,
    },
    /// Crash-recovery for the per-exec ACE bookkeeping.
    Acl {
        #[command(subcommand)]
        sub: AclCmd,
    },
    /// Spawn a process inside the sandbox as one account.
    ///
    /// Two-hop launch: this process (the broker, real user) reads the
    /// account's credential then `CreateProcessWithLogonW`s `srt-win
    /// runner` under it. The child runs under the shape-G restricted
    /// token (see [`crate::token`]); its exit code is propagated.
    ///
    /// The account's folders are granted for the run's life and
    /// released when the child tree ends. With `--lease`, an account
    /// is held exclusively for the broker's life: the named one, or
    /// when another broker holds it, the next free pool account.
    ///
    /// Requires `srt-win install`; otherwise exits **15**. A
    /// mapped/network-drive cwd exits **16**.
    Exec {
        /// The account to run as (`hs-sandbox-host` or
        /// `hs-sandbox-1`..`hs-sandbox-8`).
        #[arg(long)]
        account: String,
        /// Take an exclusive lease for this broker's life on the
        /// account, or on the next free pool account when another
        /// broker holds it; wait while every pool account is held.
        #[arg(long)]
        lease: bool,
        /// Grant read+execute (`(OI)(CI)`) to the account on `<PATH>`
        /// for this exec. Repeatable.
        #[arg(long = "grant-read")]
        grant_read: Vec<String>,
        /// Grant modify (without `FILE_DELETE_CHILD`, `(OI)(CI)`) to
        /// the account on `<PATH>` for this exec. Repeatable.
        #[arg(long = "grant-write")]
        grant_write: Vec<String>,
        /// Per-exec read-deny: an additive DENY ACE (and a parent
        /// `FILE_DELETE_CHILD` DENY) for the account on `<PATH>`.
        /// Repeatable.
        #[arg(long = "deny-read")]
        deny_read: Vec<String>,
        /// Per-exec write-deny — see `--deny-read`.
        #[arg(long = "deny-write")]
        deny_write: Vec<String>,
        /// `KEY=VALUE` overlaid on the account's profile environment
        /// when building the child's env block. Repeatable.
        #[arg(long = "env", value_name = "KEY=VALUE")]
        env: Vec<String>,
        /// Suppress informational stderr (progress lines). Actual
        /// errors still print.
        #[arg(long)]
        quiet: bool,
        /// Target executable followed by its arguments. Use `--`
        /// to terminate srt-win's own option parsing.
        #[arg(
            trailing_var_arg = true,
            allow_hyphen_values = true,
            required = true,
            num_args = 1..,
        )]
        target: Vec<String>,
    },
    /// Inside-the-logon half of `exec`. Not intended to be invoked
    /// directly.
    #[command(hide = true)]
    Runner,
}

#[derive(Subcommand)]
enum WfpCmd {
    /// Behavioral egress-block probe — the non-elevated readiness
    /// check for the WFP fence. Spawns the runner as the host account
    /// which attempts a direct TCP connect to `target`.
    ///
    /// Prints `{"egress_probe":"blocked"|"connected"|"unreachable",
    /// "target":…}` and exits **0** (blocked = fence active), **3**
    /// (connected = fence MISSING), **2** (unreachable), or **15**
    /// when the host account is not provisioned.
    Verify {
        /// Probe target (`host:port`).
        #[arg(long)]
        target: String,
    },
}

#[derive(Subcommand)]
enum AclCmd {
    /// Prune dead brokers and drop orphaned per-exec ACEs (per
    /// trustee SID).
    Recover {
        #[arg(long)]
        force: bool,
        /// Emit `{"deadBrokers": N, "acesRevoked": N}` on stdout.
        #[arg(long)]
        json: bool,
    },
}

/// Output of [`canonicalize_ace_targets`].
struct AceTargets {
    /// `(canonical_path, ace)` to hand to `apply_aces`.
    targets: Vec<(String, srt_win::acl::SbAce)>,
    /// Inputs that could not be canonicalized (soft-skip).
    bad_inputs: Vec<(String, String)>,
}

/// Canonicalize `(paths, ace)` pairs for the per-exec deny set. Per-path
/// canonicalize failure is soft (skipped); a glob is a HARD error. A
/// `Deny` target that does not exist is materialized via
/// [`create_placeholder_chain`] (trailing `\`/`/` ⇒ directory leaf);
/// its placeholder intermediates get [`SbAce::DenyDelete`].
///
/// Runs under `with_init_lock` so placeholder creation, its DB
/// record, and the ancestor-discovery query serialize with
/// `apply_aces`.
///
/// [`create_placeholder_chain`]: srt_win::path_id::create_placeholder_chain
/// [`SbAce::DenyDelete`]: srt_win::acl::SbAce::DenyDelete
fn canonicalize_ace_targets(
    db: &srt_win::state_db::Locked,
    label: &str,
    inputs: &[(&[String], srt_win::acl::SbAce)],
) -> anyhow::Result<AceTargets> {
    use anyhow::anyhow;
    use srt_win::acl::SbAce;
    use srt_win::path_id::{
        CanonError, canonicalize_path, create_placeholder_chain, is_unc_path, strip_extended_prefix,
    };
    use std::io::ErrorKind;
    let mut targets = Vec::new();
    let mut bad_inputs = Vec::new();
    // Deepest-first so overlapping non-existent denies materialize as
    // dir + file, not file (which would then fail the deeper target).
    let mut flat: Vec<(&String, SbAce)> = inputs
        .iter()
        .flat_map(|(list, ace)| list.iter().map(move |p| (p, *ace)))
        .collect();
    flat.sort_by_cached_key(|(p, _)| {
        std::cmp::Reverse(
            strip_extended_prefix(p)
                .trim_end_matches(['\\', '/'])
                .bytes()
                .filter(|b| *b == b'\\' || *b == b'/')
                .count(),
        )
    });
    for (p, ace) in flat {
        let canon = match canonicalize_path(p) {
            Ok((c, _is_dir)) => c,
            Err(CanonError::Glob) => {
                return Err(anyhow!(
                    "Windows fs {label} requires explicit file \
                     or directory paths; got glob '{p}'."
                ));
            }
            Err(CanonError::NotFound(_)) if matches!(ace, SbAce::Deny(_)) => {
                if is_unc_path(p) {
                    eprintln!(
                        "srt-win: deny target '{p}' is a UNC path \
                         and does not exist; dropping — the local \
                         ACL model does not cover SMB shares"
                    );
                    continue;
                }
                let leaf_is_dir = p.ends_with(['\\', '/']);
                match create_placeholder_chain(p, leaf_is_dir, |c| db.record_placeholder(c)) {
                    Ok((leaf_canon, chain)) => {
                        if !chain.is_empty() {
                            eprintln!(
                                "srt-win: deny target '{p}' does \
                                 not exist; created {} placeholder \
                                 component(s) and stamping the chain",
                                chain.len(),
                            );
                        }
                        leaf_canon
                    }
                    Err(e) => {
                        let io_kind = e
                            .root_cause()
                            .downcast_ref::<std::io::Error>()
                            .map(|io| io.kind());
                        if matches!(
                            io_kind,
                            Some(ErrorKind::PermissionDenied | ErrorKind::NotFound)
                        ) {
                            eprintln!(
                                "srt-win: cannot create placeholder \
                                 for deny target '{p}' ({e:#}); \
                                 dropping — the sandbox cannot \
                                 create there either"
                            );
                        } else {
                            bad_inputs.push((p.clone(), format!("{e:#}")));
                        }
                        continue;
                    }
                }
            }
            Err(CanonError::NotFound(e) | CanonError::Other(e)) => {
                bad_inputs.push((p.clone(), format!("{e:#}")));
                continue;
            }
        };
        targets.push((canon.clone(), ace));
        if matches!(ace, SbAce::Deny(_)) {
            for anc in db.placeholder_ancestors_of(&canon)? {
                targets.push((anc, SbAce::DenyDelete));
            }
        }
    }
    Ok(AceTargets {
        targets,
        bad_inputs,
    })
}

/// The `accounts` object of `status`: whether the whole pool is
/// provisioned, whether the host account is, and how many pool
/// accounts are.
fn accounts_status_json() -> anyhow::Result<serde_json::Value> {
    use serde_json::json;
    use srt_win::{install, user};
    let setup = install::read_setup().ok().flatten();
    let marker_ok = setup
        .as_ref()
        .map(|s| s.marker_version == install::SETUP_VERSION)
        .unwrap_or(false);
    let account_ok = |name: &str| -> bool {
        user::status(name)
            .map(|st| st.exists && st.in_sandbox_group)
            .unwrap_or(false)
            && install::cred_present(name)
    };
    let host = account_ok(user::HOST_ACCOUNT);
    let mut pool = 0usize;
    for i in 1..=user::POOL_SIZE {
        if account_ok(&user::pool_account(i)) {
            pool += 1;
        }
    }
    Ok(json!({
        "provisioned": marker_ok && host && pool == user::POOL_SIZE,
        "host": host,
        "pool": pool,
    }))
}

/// The `ambient` object of `status`: each recorded ambient-deny path
/// and whether its group-SID deny ACE is on disk.
fn ambient_status_json() -> anyhow::Result<serde_json::Value> {
    use serde_json::json;
    use srt_win::{acl, install};
    let gsid = install::read_setup().ok().flatten().map(|s| s.group_sid);
    let mut paths = Vec::new();
    for p in install::ambient_recorded_paths()? {
        let present = match &gsid {
            Some(g) => acl::sandbox_deny_present(&p, g).unwrap_or(false),
            None => false,
        };
        paths.push(json!({ "path": p, "present": present }));
    }
    Ok(json!({ "paths": paths }))
}

/// Ancestor `Traverse` grants for every leaf in `leaf_canons` and
/// for `cwd_canon` — every strict ancestor up to the volume root,
/// this-folder-only. Deduped. Applied best-effort (a volume root
/// owned by SYSTEM cannot be written by a non-elevated broker; the
/// account still traverses via `SeChangeNotifyPrivilege`).
fn ancestor_traverse_targets(
    leaf_canons: &[String],
    cwd_canon: Option<&str>,
) -> Vec<(String, srt_win::acl::SbAce)> {
    use std::collections::BTreeSet;
    use std::path::Path;
    fn push_ancestors(set: &mut BTreeSet<String>, p: &str) {
        let mut anc = Path::new(p).ancestors();
        anc.next(); // skip the leaf itself
        for a in anc {
            let s = a.display().to_string();
            if s.is_empty() {
                break;
            }
            set.insert(s);
        }
    }
    let mut set = BTreeSet::new();
    for c in leaf_canons {
        push_ancestors(&mut set, c);
    }
    if let Some(c) = cwd_canon {
        push_ancestors(&mut set, c);
    }
    set.into_iter()
        .map(|p| (p, srt_win::acl::SbAce::Traverse))
        .collect()
}

/// Drop-guarded per-exec release. Constructed after the ACEs are
/// stamped so EVERY exit path between stamp and `process::exit`
/// releases every hold of `holder`.
struct PerExecRestore {
    holder: srt_win::state_db::HolderPid,
    quiet: bool,
}

impl Drop for PerExecRestore {
    fn drop(&mut self) {
        use srt_win::state_db;
        match state_db::with_init_lock(self.holder, false, |db| db.release_aces()) {
            Ok(((_, failed), _)) => {
                if failed > 0 && !self.quiet {
                    eprintln!(
                        "srt-win: WARNING: per-exec release left {failed} \
                         ACE(s) in place (fail-closed); `srt-win acl \
                         recover` clears them once pid {} is dead",
                        self.holder.0,
                    );
                }
            }
            Err(e) => eprintln!(
                "srt-win: WARNING: per-exec release failed ({e:#}); \
                 leftover ACEs are reaped by the next `acl` op once pid \
                 {} is dead",
                self.holder.0,
            ),
        }
    }
}

fn run(cli: Cli, args: &[OsString]) -> anyhow::Result<()> {
    use anyhow::{Context, anyhow};
    use serde_json::json;
    use srt_win::wfp;

    let sl = wfp::DEFAULT_SUBLAYER_GUID;

    match cli.cmd {
        // ─── install ───────────────────────────────────────────────
        Cmd::Install {
            proxy_port_range,
            force,
        } => {
            use srt_win::{install, user};
            if let Some(code) = maybe_self_elevate(args)? {
                std::process::exit(code);
            }
            let range = match &proxy_port_range {
                Some(s) => wfp::parse_port_range(s)
                    .with_context(|| format!("invalid --proxy-port-range '{s}'"))?,
                None => wfp::DEFAULT_PROXY_PORT_RANGE,
            };
            let ambient_targets = srt_win::ambient::ambient_deny_targets();
            let existing = install::read_setup().ok().flatten();

            // Idempotency / conflict pre-check.
            if !force
                && let Ok(st) = wfp::filter_status(&sl)
                && st.state == "installed"
            {
                let want = [range.0, range.1];
                if st.port_range != Some(want) {
                    let have = st
                        .port_range
                        .map(|[l, h]| format!("{l}-{h}"))
                        .unwrap_or_else(|| "<unknown>".into());
                    eprintln!(
                        "srt-win: error: already installed with \
                         port_range={have}; requested {}-{}. Pass \
                         --force to replace, or run `srt-win uninstall` \
                         first.",
                        range.0, range.1,
                    );
                    std::process::exit(13);
                }
                let group_sid = existing.as_ref().map(|s| s.group_sid.clone());
                let marker_ok = existing
                    .as_ref()
                    .map(|s| s.marker_version == install::SETUP_VERSION)
                    .unwrap_or(false);
                let all_ok = user::all_account_names().iter().all(|n| {
                    user::status(n)
                        .map(|st| st.exists && st.in_sandbox_group)
                        .unwrap_or(false)
                        && install::cred_present(n)
                });
                let ambient_ok = group_sid
                    .as_deref()
                    .map(|g| install::ambient_complete(g, &ambient_targets))
                    .unwrap_or(false);
                if marker_ok
                    && all_ok
                    && ambient_ok
                    && let Some(g) = &group_sid
                {
                    // Re-assert the logon denials (a domain GPO
                    // refresh can strip local LSA rights) before the
                    // early-out; a failure falls through to the full
                    // (idempotent) install.
                    if let Err(e) = user::apply_logon_denials(g) {
                        eprintln!(
                            "srt-win: warning: re-asserting logon denials: \
                             {e:#} — completing full install",
                        );
                    } else {
                        eprintln!(
                            "srt-win: already installed (port_range={}-{}, \
                             filters={}); no changes",
                            range.0, range.1, st.filters,
                        );
                        return Ok(());
                    }
                }
                eprintln!("srt-win: partial install detected — completing");
            }

            // Group + accounts + per-account credentials. Marker is
            // written LAST as the commit point, so a crash here leaves
            // the install visibly incomplete and a re-run finishes it.
            let (group_sid, pus) =
                match (|| -> anyhow::Result<(String, Vec<user::ProvisionedUser>)> {
                    let group_sid = user::ensure_group().context("ensure group")?;
                    install::provision_machine_store(&group_sid)
                        .context("provision machine store")?;
                    let mut pus = Vec::new();
                    for name in user::all_account_names() {
                        let pu = user::provision_account(&name)
                            .with_context(|| format!("provision {name}"))?;
                        install::write_account_cred(&pu, &group_sid)
                            .with_context(|| format!("write credential for {name}"))?;
                        pus.push(pu);
                    }
                    user::apply_logon_denials(&group_sid).context("stamp logon denials")?;
                    Ok((group_sid, pus))
                })() {
                    Ok(v) => v,
                    Err(e) => {
                        eprintln!("srt-win: error: account step: {e:#}");
                        std::process::exit(14);
                    }
                };

            // Ambient write-denies on the GROUP SID.
            match install::set_ambient_denies(&group_sid, &ambient_targets) {
                Ok(r) if r.applied.is_empty() && !r.failed.is_empty() => {
                    eprintln!(
                        "srt-win: error: ambient write-deny stamps: all \
                         {} target(s) failed (see warnings above)",
                        r.failed.len(),
                    );
                    std::process::exit(17);
                }
                Ok(r) => eprintln!(
                    "srt-win: ambient write-deny stamped on {} system \
                     path(s){}",
                    r.applied.len(),
                    if r.failed.is_empty() {
                        String::new()
                    } else {
                        format!(" ({} failed — recorded)", r.failed.len())
                    },
                ),
                Err(e) => {
                    eprintln!("srt-win: error: ambient write-deny stamps: {e:#}");
                    std::process::exit(17);
                }
            }

            // WFP fence blocking all account SIDs.
            let sids: Vec<String> = pus.iter().map(|p| p.sid.clone()).collect();
            if let Err(e) = wfp::install_filters(&sl, &sids, range) {
                eprintln!("srt-win: error: WFP install: {e:#}");
                std::process::exit(12);
            }

            // Commit point.
            if let Err(e) = install::write_marker(&group_sid) {
                eprintln!("srt-win: error: write setup marker: {e:#}");
                std::process::exit(14);
            }
            eprintln!(
                "srt-win: installed (proxy_port_range={}-{}, filters={}, \
                 accounts={}, group={} sid={})",
                range.0,
                range.1,
                wfp::FILTER_COUNT,
                sids.len(),
                user::SANDBOX_GROUP,
                group_sid,
            );
        }

        // ─── uninstall ─────────────────────────────────────────────
        Cmd::Uninstall => {
            use srt_win::{install, user};
            if let Some(code) = maybe_self_elevate(args)? {
                std::process::exit(code);
            }
            let n = wfp::uninstall_filters(&sl)?;
            let recorded = install::read_setup().ok().flatten();
            // Ambient denies key on the group; remove them while the
            // group still resolves.
            if let Some(s) = &recorded {
                match install::clear_ambient_denies(&s.group_sid) {
                    Ok(k) if k > 0 => {
                        eprintln!("srt-win: ambient write-deny removed from {k} system path(s)")
                    }
                    Ok(_) => {}
                    Err(e) => eprintln!("srt-win: warning: ambient write-deny cleanup: {e:#}"),
                }
            }
            for name in user::all_account_names() {
                user::deprovision_account(&name).with_context(|| format!("deprovision {name}"))?;
            }
            if let Ok(gsid) = srt_win::sid::lookup_account_sid(user::SANDBOX_GROUP)
                && let Err(e) = user::remove_logon_denials(&gsid)
            {
                eprintln!("srt-win: warning: removing logon denials: {e:#}");
            }
            user::delete_group().context("delete sandbox group")?;
            install::clear_setup().context("clear setup marker + credentials")?;
            eprintln!(
                "srt-win: uninstalled ({n} filter(s) removed; accounts, \
                 group, and registry key removed)."
            );
        }

        // ─── status ────────────────────────────────────────────────
        Cmd::Status => {
            let st = wfp::filter_status(&sl)?;
            let [lo, hi] = st.port_range.unwrap_or([
                wfp::DEFAULT_PROXY_PORT_RANGE.0,
                wfp::DEFAULT_PROXY_PORT_RANGE.1,
            ]);
            println!(
                "{}",
                json!({
                    "accounts": accounts_status_json()?,
                    "wfp": st,
                    "ambient": ambient_status_json()?,
                    "proxyPortRange": [lo, hi],
                })
            );
        }

        // ─── wfp verify ────────────────────────────────────────────
        Cmd::Wfp {
            sub: WfpCmd::Verify { target },
        } => {
            use srt_win::{install, logon, runner, user};
            let r = install::read_cred(user::HOST_ACCOUNT).and_then(|c| {
                let sid = install::account_sid(user::HOST_ACCOUNT)?
                    .ok_or_else(|| anyhow!("host account not provisioned"))?;
                Ok((sid, c))
            });
            let (sb_sid, cred) = match r {
                Ok(v) => v,
                Err(e) => {
                    eprintln!("srt-win: error: wfp verify: {e:#}");
                    std::process::exit(15);
                }
            };
            let code = logon::spawn_runner(
                &cred.user,
                &cred.pw,
                &sb_sid,
                None,
                &runner::RunnerCmd::ProbeEgress {
                    target: target.clone(),
                },
                false,
            )
            .context("spawn runner for egress probe")?;
            let probe = match code {
                0 => "blocked",
                3 => "connected",
                2 => "unreachable",
                _ => "error",
            };
            println!(
                "{}",
                json!({
                    "egress_probe": probe,
                    "target": target,
                    "runner_exit": code,
                })
            );
            let _ = std::io::Write::flush(&mut std::io::stdout());
            std::process::exit(code as i32);
        }

        // ─── acl recover ───────────────────────────────────────────
        Cmd::Acl {
            sub:
                AclCmd::Recover {
                    force,
                    json: as_json,
                },
        } => {
            use srt_win::state_db;
            let ((), report) =
                state_db::with_init_lock(state_db::HolderPid(std::process::id()), force, |_db| {
                    Ok(())
                })?;
            eprintln!(
                "srt-win: acl recover — pruned {} dead broker(s), \
                 revoked {} orphan ACE(s)",
                report.dead_brokers, report.aces_revoked,
            );
            if as_json {
                println!(
                    "{}",
                    json!({
                        "deadBrokers": report.dead_brokers,
                        "acesRevoked": report.aces_revoked,
                    })
                );
            }
        }

        // ─── runner ────────────────────────────────────────────────
        Cmd::Runner => {
            let code = srt_win::runner::run()?;
            std::process::exit(code as i32);
        }

        // ─── exec ──────────────────────────────────────────────────
        Cmd::Exec {
            account,
            lease,
            grant_read,
            grant_write,
            deny_read,
            deny_write,
            env,
            quiet,
            target,
        } => {
            use srt_win::{acl, install, logon, runner, state_db};

            let account_record = |account: &str| {
                install::read_cred(account).and_then(|c| {
                    let sid = install::account_sid(account)?
                        .ok_or_else(|| anyhow!("account '{account}' has no SID record"))?;
                    Ok((c, sid))
                })
            };
            // The named account's record first, so the exit-15
            // fast-fail fires before any lease/ACL work.
            if let Err(e) = account_record(&account) {
                eprintln!(
                    "srt-win: error: account '{account}' not \
                     provisioned ({e:#}). Run `srt-win install`."
                );
                std::process::exit(15);
            }

            // Lease BEFORE anything is stamped or started; the run then
            // goes to the account the lease holds.
            let (account, _lease) = if lease {
                let (leased, file) = install::lease_pool_account(&account)?;
                (leased, Some(file))
            } else {
                (account, None)
            };
            let (cred, sb_sid) = account_record(&account)?;

            // Share-lock current_exe() so a sandboxed child can't
            // rename/overwrite the broker binary mid-exec.
            // Warn-and-continue (defense-in-depth only).
            let _exe_lock = srt_win::self_protect::share_lock_current_exe()
                .inspect_err(|e| {
                    if !quiet {
                        eprintln!(
                            "srt-win: WARNING: share-lock current_exe: \
                             {e:#} (proceeding; defense-in-depth only)"
                        )
                    }
                })
                .ok();

            let cwd = std::env::current_dir()
                .ok()
                .and_then(|p| p.to_str().map(String::from));
            let cwd_canon = cwd
                .as_deref()
                .and_then(|c| srt_win::path_id::canonicalize_path(c).ok())
                .map(|(canon, _)| canon);

            // Stamp write grants and per-exec denies (strict), read
            // grants and traverse ancestors (best-effort), holder = this
            // PID, trustee = the account SID.
            let per_exec_guard = {
                let own = state_db::HolderPid(std::process::id());
                let (_r, _report) = state_db::with_init_lock(own, false, |db| {
                    let mut grant_canons: Vec<String> = Vec::new();
                    let mut grant_target = |p: &str| -> anyhow::Result<Option<String>> {
                        use srt_win::path_id::{CanonError, canonicalize_path};
                        match canonicalize_path(p) {
                            Ok((canon, _)) => {
                                grant_canons.push(canon.clone());
                                Ok(Some(canon))
                            }
                            Err(CanonError::Glob) => {
                                Err(anyhow!("--grant-* got a glob '{p}'; use explicit paths"))
                            }
                            Err(CanonError::NotFound(_)) => {
                                if !quiet {
                                    eprintln!(
                                        "srt-win: --grant-* target '{p}' does not \
                                         exist; skipping"
                                    );
                                }
                                Ok(None)
                            }
                            Err(CanonError::Other(e)) => Err(anyhow!("--grant-* '{p}': {e:#}")),
                        }
                    };
                    // A read grant only widens what the path's own DACL
                    // allows, so one the broker cannot write (a folder
                    // under Program Files) is skipped, not fatal.
                    let mut reads: Vec<(String, acl::SbAce)> = Vec::new();
                    for p in &grant_read {
                        if let Some(canon) = grant_target(p)? {
                            reads.push((canon, acl::SbAce::Grant(acl::GrantMask::ReadOnly)));
                        }
                    }
                    let mut strict: Vec<(String, acl::SbAce)> = Vec::new();
                    for p in &grant_write {
                        if let Some(canon) = grant_target(p)? {
                            strict.push((canon, acl::SbAce::Grant(acl::GrantMask::Modify)));
                        }
                    }
                    let deny = canonicalize_ace_targets(
                        db,
                        "deny",
                        &[
                            (&deny_read, acl::SbAce::Deny(acl::DenyMask::ReadDeny)),
                            (&deny_write, acl::SbAce::Deny(acl::DenyMask::WriteDeny)),
                        ],
                    )?;
                    if let Some((p, e)) = deny.bad_inputs.first() {
                        return Err(anyhow!("--deny-*: '{p}': {e}"));
                    }
                    strict.extend(deny.targets);
                    let (_w, failed) = db.apply_aces(&sb_sid, &strict)?;
                    if failed > 0 {
                        return Err(anyhow!(
                            "per-exec ACEs: {failed} of {} path(s) could \
                             not be stamped; rolled back",
                            strict.len(),
                        ));
                    }
                    let rskip = db.apply_aces_lenient(&sb_sid, &reads)?;
                    if !rskip.is_empty() && !quiet {
                        rskip.iter().for_each(|line| eprintln!("{line}"));
                        eprintln!(
                            "srt-win: {} read grant(s) skipped (unwritable; \
                             the path's own DACL decides)",
                            rskip.len()
                        );
                    }
                    // Traverse ancestors — best-effort so an unwritable
                    // volume root does not fail the exec.
                    let trav = ancestor_traverse_targets(&grant_canons, cwd_canon.as_deref());
                    let tskip = db.apply_aces_lenient(&sb_sid, &trav)?;
                    if !tskip.is_empty() && !quiet {
                        tskip.iter().for_each(|line| eprintln!("{line}"));
                        eprintln!(
                            "srt-win: {} ancestor-traverse stamp(s) \
                             skipped (unwritable; SeChangeNotify covers \
                             traversal)",
                            tskip.len()
                        );
                    }
                    if !quiet {
                        eprintln!(
                            "srt-win: per-exec ACEs stamped for '{account}' \
                             (holder_pid={})",
                            own.0,
                        );
                    }
                    Ok(())
                })
                .context("per-exec ACEs")?;
                PerExecRestore { holder: own, quiet }
            };

            // Self-protect the broker before the logon.
            let real_user = srt_win::sid::current_user_sid()?;
            if let Err(e) = srt_win::self_protect::install_broker_dacl(Some(&real_user)) {
                eprintln!("srt-win: WARNING: install_broker_dacl: {e:#}");
            }

            let env_overlay: Vec<(String, String)> = env
                .iter()
                .map(|kv| {
                    kv.split_once('=')
                        .map(|(k, v)| (k.to_string(), v.to_string()))
                        .ok_or_else(|| {
                            anyhow!("--env value '{kv}' has no '=' (expected KEY=VALUE)")
                        })
                })
                .collect::<anyhow::Result<_>>()?;
            if !quiet {
                eprintln!(
                    "srt-win: launching runner as '{}' (overlay={} var(s))",
                    cred.user,
                    env_overlay.len(),
                );
            }
            let code = match logon::spawn_runner(
                &cred.user,
                &cred.pw,
                &sb_sid,
                cwd.as_deref(),
                &runner::RunnerCmd::Exec(runner::RunnerSpec {
                    argv: target,
                    env_overlay,
                }),
                quiet,
            ) {
                Ok(c) => c,
                Err(e) => {
                    let m = e.downcast::<logon::MappedDriveCwd>()?;
                    eprintln!(
                        "{}",
                        json!({
                            "code": "mapped_drive_cwd",
                            "drive": m.drive,
                            "message": m.to_string(),
                        })
                    );
                    drop(per_exec_guard);
                    std::process::exit(16);
                }
            };
            // process::exit skips destructors, so release explicitly
            // before it. `cred` also drops here (zeroing the password).
            drop(per_exec_guard);
            std::process::exit(code as i32);
        }
    }
    Ok(())
}

fn is_elevated() -> anyhow::Result<bool> {
    use anyhow::Context;
    use std::ffi::c_void;
    use std::mem::size_of;
    use windows::Win32::Foundation::{CloseHandle, HANDLE};
    use windows::Win32::Security::{
        GetTokenInformation, TOKEN_ELEVATION, TOKEN_QUERY, TokenElevation,
    };
    use windows::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};
    unsafe {
        let mut tok = HANDLE::default();
        OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut tok).context("OpenProcessToken")?;
        let mut elev = TOKEN_ELEVATION::default();
        let mut ret = 0u32;
        let r = GetTokenInformation(
            tok,
            TokenElevation,
            Some(&mut elev as *mut _ as *mut c_void),
            size_of::<TOKEN_ELEVATION>() as u32,
            &mut ret,
        );
        let _ = CloseHandle(tok);
        r.context("GetTokenInformation(TokenElevation)")?;
        Ok(elev.TokenIsElevated != 0)
    }
}

/// If not already elevated, re-launch ourselves with the same argv
/// via `ShellExecuteExW(verb="runas")` — one UAC prompt — wait for
/// the elevated child, and return its exit code. If already elevated,
/// returns `Ok(None)`. On UAC cancel (`ERROR_CANCELLED`), exits with
/// code **10** so the caller's contract holds.
///
/// The elevated child runs in its own hidden console; its
/// stdout/stderr are not relayed. For `install`/`uninstall` the exit
/// code is the contract.
fn maybe_self_elevate(args: &[OsString]) -> anyhow::Result<Option<i32>> {
    use anyhow::Context;
    use srt_win::launch::quote_arg;
    use srt_win::util::wstr;
    use windows::Win32::Foundation::{CloseHandle, ERROR_CANCELLED, GetLastError};
    use windows::Win32::System::Threading::{GetExitCodeProcess, INFINITE, WaitForSingleObject};
    use windows::Win32::UI::Shell::{
        SEE_MASK_NO_CONSOLE, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW, ShellExecuteExW,
    };
    use windows::Win32::UI::WindowsAndMessaging::SW_HIDE;
    use windows::core::PCWSTR;

    if is_elevated()? {
        return Ok(None);
    }

    let exe = std::env::current_exe().context("current_exe")?;
    let exe_str = exe.to_str().ok_or_else(|| {
        anyhow::anyhow!(
            "current_exe path '{}' is not representable as UTF-8; \
             cannot self-elevate",
            exe.display()
        )
    })?;
    let exe_w = wstr(exe_str);
    // Rebuild `args[1..]` with CommandLineToArgvW-compatible quoting
    // so the elevated child parses identically. `lpFile` fixes the
    // child's argv[0] to the real exe path.
    let params = args
        .iter()
        .skip(1)
        .map(|a| quote_arg(&a.to_string_lossy()))
        .collect::<Vec<_>>()
        .join(" ");
    let params_w = wstr(&params);
    let verb_w = wstr("runas");

    let mut sei = SHELLEXECUTEINFOW {
        cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: SEE_MASK_NOCLOSEPROCESS | SEE_MASK_NO_CONSOLE,
        lpVerb: PCWSTR(verb_w.as_ptr()),
        lpFile: PCWSTR(exe_w.as_ptr()),
        lpParameters: PCWSTR(params_w.as_ptr()),
        nShow: SW_HIDE.0,
        ..Default::default()
    };
    // SAFETY: sei is fully initialized; the wide-string buffers
    // outlive the call.
    let ok = unsafe { ShellExecuteExW(&mut sei) };
    if ok.is_err() {
        let err = unsafe { GetLastError() };
        if err == ERROR_CANCELLED {
            eprintln!("srt-win: UAC prompt cancelled by user");
            std::process::exit(10);
        }
        return Err(anyhow::anyhow!(
            "ShellExecuteExW(runas): {} ({})",
            std::io::Error::from_raw_os_error(err.0 as i32),
            err.0,
        ));
    }
    let h = sei.hProcess;
    if h.is_invalid() {
        return Err(anyhow::anyhow!(
            "ShellExecuteExW returned no process handle"
        ));
    }
    let wait = unsafe { WaitForSingleObject(h, INFINITE) };
    if wait == windows::Win32::Foundation::WAIT_FAILED {
        let err = std::io::Error::last_os_error();
        unsafe {
            let _ = CloseHandle(h);
        }
        return Err(anyhow::anyhow!(
            "WaitForSingleObject(elevated child): {err}"
        ));
    }
    let mut code: u32 = 1;
    unsafe {
        GetExitCodeProcess(h, &mut code).context("GetExitCodeProcess(elevated child)")?;
        let _ = CloseHandle(h);
    }
    Ok(Some(code as i32))
}
