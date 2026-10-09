//! The fence as the agent harness reaches it: the policy of a command, its
//! wrap, what it was kept from, the approvals of a conversation, and the
//! operating system's hold on its processes.

use std::path::PathBuf;

use ports::async_trait;
use ports::sandbox::{
    Approved, FencedRun, Folders as PortFolders, Owner, RunPolicy as PortPolicy, Sandbox,
    Violations, Wrap, Wrapped,
};

use crate::runs::{find_bash, kill_tree};
use crate::{Fence, Fenced, Folders, RunPolicy, WrapOptions, app_owner, conversation_owner};

fn owner_of(owner: &Owner) -> String {
    match owner {
        Owner::App(app) => app_owner(app),
        Owner::Conversation { app, session } => conversation_owner(app, session),
    }
}

fn policy_of(policy: PortPolicy) -> RunPolicy {
    RunPolicy {
        folders: policy
            .folders
            .into_iter()
            .map(|f: PortFolders| Folders {
                owner: owner_of(&f.owner),
                write: f.write,
                read: f.read,
                create: f.create,
            })
            .collect(),
        hosts: policy.hosts,
        every_host: policy.every_host,
    }
}

struct Run(Fenced);

#[async_trait]
impl FencedRun for Run {
    fn violations(&self, stderr: &str) -> Violations {
        self.0.violations(stderr)
    }

    async fn release(self: Box<Self>) {
        self.0.release().await;
    }
}

#[async_trait]
impl Sandbox for Fence {
    fn enforced(&self) -> bool {
        Fence::enforced(self)
    }

    fn reaches_home(&self) -> bool {
        Fence::reaches_home(self)
    }

    fn app_data_dir(&self) -> PathBuf {
        Fence::app_data_dir(self).to_path_buf()
    }

    fn approved_in(&self, scope: &str) -> Approved {
        Fence::approved_in(self, scope)
    }

    fn approve(&self, scope: &str, paths: &[String], hosts: &[String]) {
        Fence::approve(self, scope, paths, hosts);
    }

    fn ready(&self, label: &str, policy: PortPolicy) {
        Fence::ready(self, label, policy_of(policy));
    }

    fn forget(&self, owner: &Owner) {
        Fence::forget(self, &owner_of(owner));
    }

    async fn wrap(&self, command: &str, wrap: Wrap) -> Result<Wrapped, String> {
        let on_wait = wrap.on_wait.clone();
        let fenced = Fence::wrap(
            self,
            command,
            WrapOptions {
                cwd: &wrap.cwd,
                policy: policy_of(wrap.policy),
                label: &wrap.label,
                on_wait: on_wait.as_deref(),
                ask_host: wrap.ask_host,
                env: wrap.env,
            },
        )
        .await?;
        Ok(Wrapped {
            argv: fenced.argv.clone(),
            env: fenced.env.clone(),
            run: Box::new(Run(fenced)),
        })
    }

    fn bash(&self) -> Result<PathBuf, String> {
        find_bash()
    }

    fn kill_tree(&self, pid: u32) {
        kill_tree(pid);
    }

    fn started_at(&self, pid: u32) -> Option<String> {
        crate::started::started_at(pid)
    }
}
