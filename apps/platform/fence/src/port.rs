//! The fence as the agent harness reaches it: the policy of a command, its
//! wrap, what it was kept from, the approvals of a conversation, and the
//! operating system's hold on its processes.

use std::path::PathBuf;

use ports::async_trait;
use ports::sandbox::{Approved, FencedRun, Sandbox, Shell, Violations, Wrap, Wrapped};

use crate::runs::kill_tree;
use crate::{Fence, Fenced};

struct Run(Fenced);

#[async_trait]
impl FencedRun for Run {
    fn violations(&self, stderr: &str, failed: bool) -> Violations {
        self.0.violations(stderr, failed)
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

    fn approve(&self, scope: &str, paths: &[String], hosts: &[String]) -> Vec<String> {
        Fence::approve(self, scope, paths, hosts)
    }

    fn approve_once(
        &self,
        scope: &str,
        run: &str,
        paths: &[String],
        hosts: &[String],
    ) -> Vec<String> {
        Fence::approve_once(self, scope, run, paths, hosts)
    }

    fn take_once(&self, scope: &str, run: &str) -> Approved {
        Fence::take_once(self, scope, run)
    }

    async fn wrap(&self, command: &str, wrap: Wrap) -> Result<Wrapped, String> {
        let fenced = Fence::wrap(self, command, wrap).await?;
        Ok(Wrapped {
            argv: fenced.argv.clone(),
            env: fenced.env.clone(),
            run: Box::new(Run(fenced)),
        })
    }

    async fn unfenced(&self, python: Option<&str>) -> Result<Shell, String> {
        Fence::unfenced(self, python).await
    }

    fn kill_tree(&self, pid: u32) {
        kill_tree(pid);
    }

    fn started_at(&self, pid: u32) -> Option<String> {
        crate::started::started_at(pid)
    }
}
