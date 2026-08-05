//! Which engine build to run on this machine.
//!
//! macOS ships one Metal build, so there is nothing to decide. Windows ships
//! three (`sidecar-bin/win-cuda`, `win-vulkan`, `win-cpu`) because no single
//! build covers the hardware zoo: CUDA is fastest but NVIDIA-only, Vulkan
//! runs on any working GPU driver (NVIDIA, AMD, Intel), and CPU runs
//! everywhere at a crawl. The daemon probes once at engine start and produces
//! an **ordered candidate list**, best first; a candidate that fails its very
//! first health check is demoted to the next (`daemon.rs`), so a broken
//! driver costs a slow start, never a dead app.
//!
//! How much of the model the GPU holds is **not decided here**: GPU
//! candidates carry `gpu_layers: None`, which the spawner passes through as
//! `--n-gpu-layers auto` — llama.cpp sizes the offload against the device's
//! actual free memory at load time. Benchmarked on a 10 GB RTX 3080 with the
//! 14B model at 9k context, `auto` holds 769 tok/s of prompt processing where
//! a forced full offload collapses to 84 tok/s in driver paging, and a
//! hand-rolled fit rule is a knife edge (a 256 MiB margin thrashed to
//! 0.7 tok/s). The engine knows its memory; we pick the build.
//!
//! Overrides, for support and for tests:
//! - `HEARTH_ENGINE_BACKEND=cuda|vulkan|cpu` — that backend only, probes
//!   ignored (the user knows better).
//! - `HEARTH_GPU_LAYERS=<n>` — a fixed offload count instead of `auto`.
//! - `HEARTH_ENGINE_BINARY` / `--engine-binary` — a single explicit binary,
//!   no selection at all. This is what every existing test and dev workflow
//!   uses, and it must keep working unchanged.

use std::path::PathBuf;

use crate::config::Config;

/// Full offload: higher than any real layer count, the documented way to say
/// "all of them". The macOS default — always right on unified memory.
pub const FULL_OFFLOAD: u32 = 999;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EngineBackend {
    /// The platform's single build (Metal on macOS) or an explicit
    /// `--engine-binary` override.
    Native,
    Cuda,
    Vulkan,
    Cpu,
}

impl std::fmt::Display for EngineBackend {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(match self {
            Self::Native => "native",
            Self::Cuda => "cuda",
            Self::Vulkan => "vulkan",
            Self::Cpu => "cpu",
        })
    }
}

/// One runnable engine choice. `gpu_layers: None` means `--n-gpu-layers auto`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SelectedEngine {
    pub backend: EngineBackend,
    pub binary: PathBuf,
    pub gpu_layers: Option<u32>,
}

impl SelectedEngine {
    /// The offload as it will appear on the command line.
    pub fn gpu_layers_label(&self) -> String {
        match self.gpu_layers {
            Some(layers) => layers.to_string(),
            None => "auto".to_owned(),
        }
    }
}

/// The ordered candidate list for this machine, best first. Never empty:
/// something is always worth *trying*, even if only so the failure is a
/// reportable "binary missing" rather than silence.
pub fn candidates(config: &Config) -> Vec<SelectedEngine> {
    let layers_override = env_gpu_layers();

    // An explicit binary short-circuits selection entirely — the contract
    // every existing test, `cargo tauri dev` flow and support instruction
    // relies on.
    if config.engine_binary_explicit {
        return vec![SelectedEngine {
            backend: EngineBackend::Native,
            binary: config.engine_binary.clone(),
            gpu_layers: Some(layers_override.unwrap_or(FULL_OFFLOAD)),
        }];
    }

    #[cfg(windows)]
    if let Some(root) = &config.engine_root {
        let list = windows_candidates(root, layers_override);
        if !list.is_empty() {
            return list;
        }
    }

    // The single-build path: macOS always, Windows only when no multi-backend
    // root exists (an old layout, or a dev box that never ran the fetch).
    vec![SelectedEngine {
        backend: EngineBackend::Native,
        binary: config.engine_binary.clone(),
        gpu_layers: Some(layers_override.unwrap_or(FULL_OFFLOAD)),
    }]
}

fn env_gpu_layers() -> Option<u32> {
    let raw = std::env::var("HEARTH_GPU_LAYERS").ok()?;
    match raw.trim().parse() {
        Ok(layers) => Some(layers),
        Err(_) => {
            tracing::warn!(raw, "ignoring unparseable HEARTH_GPU_LAYERS");
            None
        }
    }
}

/// What the probes saw, separated from *acting* on it so the ordering logic
/// is testable on any machine.
#[cfg(windows)]
#[derive(Debug, Clone, Copy)]
struct ProbeReport {
    /// An NVIDIA hardware adapter exists.
    nvidia_adapter: bool,
    /// Any non-software adapter exists.
    hardware_adapter: bool,
    /// `nvcuda.dll` loads — the driver is actually installed, not just the
    /// card present.
    cuda_loadable: bool,
    /// `vulkan-1.dll` loads.
    vulkan_loadable: bool,
}

#[cfg(windows)]
fn windows_candidates(root: &std::path::Path, layers_override: Option<u32>) -> Vec<SelectedEngine> {
    const NVIDIA: u32 = 0x10DE;

    let adapters = gpu::adapters();
    let report = ProbeReport {
        nvidia_adapter: adapters.iter().any(|a| a.vendor_id == NVIDIA && !a.is_software),
        hardware_adapter: adapters.iter().any(|a| !a.is_software),
        cuda_loadable: gpu::library_loads("nvcuda.dll"),
        vulkan_loadable: gpu::library_loads("vulkan-1.dll"),
    };
    ordered_candidates(root, report, layers_override)
}

#[cfg(windows)]
fn ordered_candidates(
    root: &std::path::Path,
    report: ProbeReport,
    layers_override: Option<u32>,
) -> Vec<SelectedEngine> {
    let binary_in = |dir: &str| {
        let path = root.join(dir).join(super::engine_binary_name());
        path.exists().then_some(path)
    };

    // A forced backend skips the probes: the escape hatch must work exactly
    // when the probes are what is wrong.
    if let Some(forced) =
        std::env::var("HEARTH_ENGINE_BACKEND").ok().map(|v| v.trim().to_lowercase())
    {
        let (dir, backend, gpu_layers) = match forced.as_str() {
            "cuda" => ("win-cuda", EngineBackend::Cuda, layers_override),
            "vulkan" => ("win-vulkan", EngineBackend::Vulkan, layers_override),
            "cpu" => ("win-cpu", EngineBackend::Cpu, Some(layers_override.unwrap_or(0))),
            other => {
                tracing::warn!(other, "ignoring unknown HEARTH_ENGINE_BACKEND");
                return ordered_without_force(root, report, layers_override);
            }
        };
        return match binary_in(dir) {
            Some(binary) => vec![SelectedEngine { backend, binary, gpu_layers }],
            None => {
                tracing::warn!(dir, "forced backend has no engine build installed");
                Vec::new()
            }
        };
    }

    ordered_without_force(root, report, layers_override)
}

#[cfg(windows)]
fn ordered_without_force(
    root: &std::path::Path,
    report: ProbeReport,
    layers_override: Option<u32>,
) -> Vec<SelectedEngine> {
    let binary_in = |dir: &str| {
        let path = root.join(dir).join(super::engine_binary_name());
        path.exists().then_some(path)
    };

    let mut out = Vec::new();

    if report.cuda_loadable && report.nvidia_adapter {
        if let Some(binary) = binary_in("win-cuda") {
            out.push(SelectedEngine {
                backend: EngineBackend::Cuda,
                binary,
                gpu_layers: layers_override,
            });
        }
    }

    if report.vulkan_loadable && report.hardware_adapter {
        if let Some(binary) = binary_in("win-vulkan") {
            out.push(SelectedEngine {
                backend: EngineBackend::Vulkan,
                binary,
                gpu_layers: layers_override,
            });
        }
    }

    if let Some(binary) = binary_in("win-cpu") {
        out.push(SelectedEngine {
            backend: EngineBackend::Cpu,
            binary,
            gpu_layers: Some(layers_override.unwrap_or(0)),
        });
    }

    out
}

/// The one COM touchpoint in the crate: DXGI adapter enumeration. Everything
/// else stays on flat Win32 through `windows-sys`.
/// The largest dedicated VRAM among hardware adapters, if any. Lives here
/// because this file is the crate's one COM touchpoint; the hardware probe
/// reads it to size the model recommendation — on a discrete-GPU Windows
/// machine, what fits is decided by VRAM, not system RAM.
#[cfg(windows)]
pub fn max_dedicated_vram_bytes() -> Option<u64> {
    gpu::adapters()
        .iter()
        .filter(|adapter| !adapter.is_software)
        .map(|adapter| adapter.dedicated_video_memory)
        .max()
        .filter(|&bytes| bytes > 0)
}

#[cfg(windows)]
mod gpu {
    #[derive(Debug, Clone, Copy)]
    pub struct AdapterInfo {
        pub vendor_id: u32,
        pub is_software: bool,
        pub dedicated_video_memory: u64,
    }

    pub fn adapters() -> Vec<AdapterInfo> {
        use windows::Win32::Graphics::Dxgi::{
            CreateDXGIFactory1, IDXGIFactory1, DXGI_ADAPTER_FLAG_SOFTWARE,
        };

        let mut out = Vec::new();
        // SAFETY: factory and adapter interfaces are reference-counted COM
        // objects released by Drop; enumeration past the end returns Err.
        unsafe {
            let Ok(factory) = CreateDXGIFactory1::<IDXGIFactory1>() else {
                return out;
            };
            let mut index = 0u32;
            while let Ok(adapter) = factory.EnumAdapters1(index) {
                if let Ok(desc) = adapter.GetDesc1() {
                    out.push(AdapterInfo {
                        vendor_id: desc.VendorId,
                        is_software: desc.Flags & DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32 != 0,
                        dedicated_video_memory: desc.DedicatedVideoMemory as u64,
                    });
                }
                index += 1;
            }
        }
        out
    }

    /// Does this DLL load? The cheapest truthful answer to "is the driver
    /// actually installed", as opposed to "is the card physically present".
    pub fn library_loads(name: &str) -> bool {
        use windows_sys::Win32::Foundation::FreeLibrary;
        use windows_sys::Win32::System::LibraryLoader::LoadLibraryW;

        let wide: Vec<u16> = name.encode_utf16().chain(std::iter::once(0)).collect();
        // SAFETY: `wide` is NUL-terminated; a successful load is paired with
        // FreeLibrary immediately.
        unsafe {
            let handle = LoadLibraryW(wide.as_ptr());
            if handle.is_null() {
                return false;
            }
            FreeLibrary(handle);
            true
        }
    }
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    /// A root with fake engine builds in the given subdirs.
    fn fake_root(dirs: &[&str]) -> tempfile::TempDir {
        let root = tempfile::tempdir().unwrap();
        for dir in dirs {
            let path = root.path().join(dir);
            std::fs::create_dir_all(&path).unwrap();
            std::fs::write(path.join(crate::engine::engine_binary_name()), b"stub").unwrap();
        }
        root
    }

    fn report(nvidia: bool, hardware: bool, cuda: bool, vulkan: bool) -> ProbeReport {
        ProbeReport {
            nvidia_adapter: nvidia,
            hardware_adapter: hardware,
            cuda_loadable: cuda,
            vulkan_loadable: vulkan,
        }
    }

    #[test]
    fn an_nvidia_box_gets_cuda_then_vulkan_then_cpu() {
        let root = fake_root(&["win-cuda", "win-vulkan", "win-cpu"]);
        let list = ordered_without_force(root.path(), report(true, true, true, true), None);
        let backends: Vec<_> = list.iter().map(|c| c.backend).collect();
        assert_eq!(backends, vec![EngineBackend::Cuda, EngineBackend::Vulkan, EngineBackend::Cpu]);
        assert_eq!(list[0].gpu_layers, None, "GPU backends defer the offload to llama.cpp");
        assert_eq!(list[0].gpu_layers_label(), "auto");
    }

    #[test]
    fn an_amd_or_intel_box_gets_vulkan_then_cpu() {
        let root = fake_root(&["win-cuda", "win-vulkan", "win-cpu"]);
        let list = ordered_without_force(root.path(), report(false, true, false, true), None);
        let backends: Vec<_> = list.iter().map(|c| c.backend).collect();
        assert_eq!(backends, vec![EngineBackend::Vulkan, EngineBackend::Cpu]);
    }

    #[test]
    fn a_card_without_its_driver_is_not_cuda() {
        // The card is present but nvcuda.dll does not load — a machine
        // freshly imaged, or a driver uninstalled. CUDA must not be tried.
        let root = fake_root(&["win-cuda", "win-vulkan", "win-cpu"]);
        let list = ordered_without_force(root.path(), report(true, true, false, true), None);
        assert_eq!(list[0].backend, EngineBackend::Vulkan);
    }

    #[test]
    fn a_machine_with_no_gpu_at_all_gets_cpu_only() {
        let root = fake_root(&["win-cuda", "win-vulkan", "win-cpu"]);
        let list = ordered_without_force(root.path(), report(false, false, false, false), None);
        let backends: Vec<_> = list.iter().map(|c| c.backend).collect();
        assert_eq!(backends, vec![EngineBackend::Cpu]);
        assert_eq!(list[0].gpu_layers, Some(0), "the CPU build has nothing to offload to");
    }

    #[test]
    fn a_missing_build_directory_is_skipped() {
        // Vulkan hardware present, but only cpu was installed.
        let root = fake_root(&["win-cpu"]);
        let list = ordered_without_force(root.path(), report(true, true, true, true), None);
        let backends: Vec<_> = list.iter().map(|c| c.backend).collect();
        assert_eq!(backends, vec![EngineBackend::Cpu]);
    }

    #[test]
    fn the_layer_override_replaces_auto_everywhere() {
        let root = fake_root(&["win-cuda", "win-vulkan", "win-cpu"]);
        let list = ordered_without_force(root.path(), report(true, true, true, true), Some(17));
        assert!(
            list.iter().all(|c| c.gpu_layers == Some(17)),
            "HEARTH_GPU_LAYERS must pin every candidate: {list:?}"
        );
    }
}
