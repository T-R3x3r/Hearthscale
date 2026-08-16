//! Hardware probe: which GPU backend to run and how much VRAM to budget.

use std::process::Command;

#[derive(Clone, Copy, Debug)]
pub enum Backend {
    Cuda,
    Vulkan,
}

#[derive(Clone, Copy, Debug)]
pub struct Probe {
    pub backend: Backend,
    pub vram_bytes: u64,
}

/// An NVIDIA GPU (nvidia-smi answers) selects the CUDA engine build; any
/// other GPU gets Vulkan. VRAM for Vulkan is assumed, not probed — replace
/// when a non-NVIDIA machine matters.
pub fn probe() -> Probe {
    let nvidia = Command::new("nvidia-smi")
        .args(["--query-gpu=memory.total", "--format=csv,noheader,nounits"])
        .output();
    if let Ok(out) = nvidia {
        if out.status.success() {
            if let Some(mib) = String::from_utf8_lossy(&out.stdout)
                .lines()
                .next()
                .and_then(|l| l.trim().parse::<u64>().ok())
            {
                return Probe {
                    backend: Backend::Cuda,
                    vram_bytes: mib * 1024 * 1024,
                };
            }
        }
    }
    Probe {
        backend: Backend::Vulkan,
        vram_bytes: 8 * 1024 * 1024 * 1024,
    }
}
