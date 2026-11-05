//! The fence as the agent harness reaches it: the policy of a command, its
//! wrap, what it was kept from, the approvals of a conversation, and the
//! operating system's hold on its processes.

use std::path::PathBuf;

use ports::async_trait;
use ports::sandbox::{
    Approved, FencedRun, RunPolicy as PortPolicy, Sandbox, Violations, Wrap, Wrapped,
};

use crate::runs::{find_bash, kill_tree};
use crate::{Fence, Fenced, Folders, RunPolicy, WrapOptions};

fn policy_of(policy: PortPolicy) -> RunPolicy {
    RunPolicy {
        folders: Folders {
            write: policy.folders.write,
            read: policy.folders.read,
            create: policy.folders.create,
        },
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

    fn app_data_dir(&self) -> PathBuf {
        Fence::app_data_dir(self).to_path_buf()
    }

    fn approved_in(&self, scope: &str) -> Approved {
        Fence::approved_in(self, scope)
    }

    fn approve(&self, scope: &str, paths: &[String], hosts: &[String]) {
        Fence::approve(self, scope, paths, hosts);
    }

    async fn wrap(&self, command: &str, wrap: Wrap) -> Result<Wrapped, String> {
        let fenced = Fence::wrap(
            self,
            command,
            WrapOptions {
                cwd: &wrap.cwd,
                policy: policy_of(wrap.policy),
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
