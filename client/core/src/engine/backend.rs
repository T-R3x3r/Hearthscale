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
//! Overrides, for support and for tests:
//! - `HEARTH_ENGINE_BACKEND=cuda|vulkan|cpu` — that backend only, probes
//!   ignored (the user knows better).
//! - `HEARTH_GPU_LAYERS=<n>` — offload count, replacing the fit rule.
//! - `HEARTH_ENGINE_BINARY` / `--engine-binary` — a single explicit binary,
//!   no selection at all. This is what every existing test and dev workflow
//!   uses, and it must keep working unchanged.

use std::path::{Path, PathBuf};

use crate::config::Config;

/// Full offload: higher than any real layer count, the documented way to say
/// "all of them".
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

/// One runnable engine choice.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SelectedEngine {
    pub backend: EngineBackend,
    pub binary: PathBuf,
    pub gpu_layers: u32,
}

/// How many layers to offload, given how much dedicated VRAM the best adapter
/// has and how big the weights are. Deliberately all-or-nothing: llama.cpp
/// handles running out of VRAM mid-load poorly (a crash, not a fallback), and
/// a partial count would need the model's layer count, which means parsing
/// GGUF headers — a recorded follow-up, not MVP. Zero still uses the GPU
/// build: prompt processing benefits even with the weights in system RAM.
///
/// The margin is weights × 1.2 + 1.5 GiB: KV cache at our context sizes plus
/// what the compositor and driver already hold.
pub fn gpu_layers_for(dedicated_vram_bytes: u64, model_size_bytes: u64) -> u32 {
    let headroom: u64 = 3 << 29; // 1.5 GiB
    let needed = model_size_bytes.saturating_mul(12) / 10;
    let needed = needed.saturating_add(headroom);
    if dedicated_vram_bytes >= needed {
        FULL_OFFLOAD
    } else {
        0
    }
}

/// The ordered candidate list for this machine and model, best first. Never
/// empty: something is always worth *trying*, even if only so the failure is
/// a reportable "binary missing" rather than silence.
pub fn candidates(config: &Config, model_size_bytes: u64) -> Vec<SelectedEngine> {
    let layers_override = env_gpu_layers();

    // An explicit binary short-circuits selection entirely — the contract
    // every existing test, `cargo tauri dev` flow and support instruction
    // relies on.
    if config.engine_binary_explicit {
        return vec![SelectedEngine {
            backend: EngineBackend::Native,
            binary: config.engine_binary.clone(),
            gpu_layers: layers_override.unwrap_or(FULL_OFFLOAD),
        }];
    }

    #[cfg(windows)]
    if let Some(root) = &config.engine_root {
        let list = windows_candidates(root, model_size_bytes, layers_override);
        if !list.is_empty() {
            return list;
        }
    }
    #[cfg(not(windows))]
    let _ = model_size_bytes;

    // The single-build path: macOS always, Windows only when no multi-backend
    // root exists (an old layout, or a dev box that never ran the fetch).
    vec![SelectedEngine {
        backend: EngineBackend::Native,
        binary: config.engine_binary.clone(),
        gpu_layers: layers_override.unwrap_or(FULL_OFFLOAD),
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
    /// Most dedicated VRAM on any NVIDIA hardware adapter, if one exists.
    nvidia_vram: Option<u64>,
    /// Most dedicated VRAM on any non-software adapter, if one exists.
    hardware_vram: Option<u64>,
    /// `nvcuda.dll` loads — the driver is actually installed, not just the
    /// card present.
    cuda_loadable: bool,
    /// `vulkan-1.dll` loads.
    vulkan_loadable: bool,
}

#[cfg(windows)]
fn windows_candidates(
    root: &Path,
    model_size_bytes: u64,
    layers_override: Option<u32>,
) -> Vec<SelectedEngine> {
    const NVIDIA: u32 = 0x10DE;

    let adapters = gpu::adapters();
    let report = ProbeReport {
        nvidia_vram: adapters
            .iter()
            .filter(|a| a.vendor_id == NVIDIA && !a.is_software)
            .map(|a| a.dedicated_vram)
            .max(),
        hardware_vram: adapters.iter().filter(|a| !a.is_software).map(|a| a.dedicated_vram).max(),
        cuda_loadable: gpu::library_loads("nvcuda.dll"),
        vulkan_loadable: gpu::library_loads("vulkan-1.dll"),
    };
    ordered_candidates(root, report, model_size_bytes, layers_override)
}

#[cfg(windows)]
fn ordered_candidates(
    root: &Path,
    report: ProbeReport,
    model_size_bytes: u64,
    layers_override: Option<u32>,
) -> Vec<SelectedEngine> {
    let binary_in = |dir: &str| {
        let path = root.join(dir).join(super::engine_binary_name());
        path.exists().then_some(path)
    };
    let layers =
        |vram: u64| layers_override.unwrap_or_else(|| gpu_layers_for(vram, model_size_bytes));

    // A forced backend skips the probes: the escape hatch must work exactly
    // when the probes are what is wrong.
    if let Some(forced) =
        std::env::var("HEARTH_ENGINE_BACKEND").ok().map(|v| v.trim().to_lowercase())
    {
        let (dir, backend, gpu_layers) = match forced.as_str() {
            "cuda" => ("win-cuda", EngineBackend::Cuda, layers(report.nvidia_vram.unwrap_or(0))),
            "vulkan" => {
                ("win-vulkan", EngineBackend::Vulkan, layers(report.hardware_vram.unwrap_or(0)))
            }
            "cpu" => ("win-cpu", EngineBackend::Cpu, layers_override.unwrap_or(0)),
            other => {
                tracing::warn!(other, "ignoring unknown HEARTH_ENGINE_BACKEND");
                return ordered_without_force(root, report, model_size_bytes, layers_override);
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

    ordered_without_force(root, report, model_size_bytes, layers_override)
}

#[cfg(windows)]
fn ordered_without_force(
    root: &Path,
    report: ProbeReport,
    model_size_bytes: u64,
    layers_override: Option<u32>,
) -> Vec<SelectedEngine> {
    let binary_in = |dir: &str| {
        let path = root.join(dir).join(super::engine_binary_name());
        path.exists().then_some(path)
    };
    let layers =
        |vram: u64| layers_override.unwrap_or_else(|| gpu_layers_for(vram, model_size_bytes));

    let mut out = Vec::new();

    if report.cuda_loadable {
        if let (Some(vram), Some(binary)) = (report.nvidia_vram, binary_in("win-cuda")) {
            out.push(SelectedEngine {
                backend: EngineBackend::Cuda,
                binary,
                gpu_layers: layers(vram),
            });
        }
    }

    if report.vulkan_loadable {
        if let (Some(vram), Some(binary)) = (report.hardware_vram, binary_in("win-vulkan")) {
            out.push(SelectedEngine {
                backend: EngineBackend::Vulkan,
                binary,
                gpu_layers: layers(vram),
            });
        }
    }

    if let Some(binary) = binary_in("win-cpu") {
        out.push(SelectedEngine {
            backend: EngineBackend::Cpu,
            binary,
            gpu_layers: layers_override.unwrap_or(0),
        });
    }

    out
}

/// The one COM touchpoint in the crate: DXGI adapter enumeration. Everything
/// else stays on flat Win32 through `windows-sys`.
#[cfg(windows)]
mod gpu {
    #[derive(Debug, Clone, Copy)]
    pub struct AdapterInfo {
        pub vendor_id: u32,
        pub dedicated_vram: u64,
        pub is_software: bool,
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
                        dedicated_vram: desc.DedicatedVideoMemory as u64,
                        is_software: desc.Flags & DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32 != 0,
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

#[cfg(test)]
mod tests {
    use super::*;

    const GIB: u64 = 1 << 30;

    #[test]
    fn a_model_that_fits_with_headroom_is_fully_offloaded() {
        // 5 GiB model needs 6 GiB + 1.5 GiB; a 8 GiB card clears it.
        assert_eq!(gpu_layers_for(8 * GIB, 5 * GIB), FULL_OFFLOAD);
    }

    #[test]
    fn a_model_that_almost_fits_stays_on_the_cpu() {
        // The dangerous case: weights alone fit, headroom does not. Partial
        // offload crashes llama.cpp mid-load, so the rule must say zero.
        assert_eq!(gpu_layers_for(6 * GIB, 5 * GIB), 0);
    }

    #[test]
    fn the_boundary_is_exact() {
        let model = 5 * GIB;
        let needed = model * 12 / 10 + (3 << 29);
        assert_eq!(gpu_layers_for(needed, model), FULL_OFFLOAD);
        assert_eq!(gpu_layers_for(needed - 1, model), 0);
    }

    #[test]
    fn no_vram_means_no_offload() {
        assert_eq!(gpu_layers_for(0, 5 * GIB), 0);
    }

    #[test]
    fn a_huge_model_does_not_overflow() {
        // The arithmetic must saturate, not panic, and a model near u64::MAX
        // must never be declared to fit in a real card.
        assert_eq!(gpu_layers_for(24 * GIB, u64::MAX), 0);
    }

    #[cfg(windows)]
    mod ordering {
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

        fn report(
            nvidia: Option<u64>,
            hardware: Option<u64>,
            cuda: bool,
            vulkan: bool,
        ) -> ProbeReport {
            ProbeReport {
                nvidia_vram: nvidia,
                hardware_vram: hardware,
                cuda_loadable: cuda,
                vulkan_loadable: vulkan,
            }
        }

        #[test]
        fn an_nvidia_box_gets_cuda_then_vulkan_then_cpu() {
            let root = fake_root(&["win-cuda", "win-vulkan", "win-cpu"]);
            let list = ordered_without_force(
                root.path(),
                report(Some(24 * GIB), Some(24 * GIB), true, true),
                5 * GIB,
                None,
            );
            let backends: Vec<_> = list.iter().map(|c| c.backend).collect();
            assert_eq!(
                backends,
                vec![EngineBackend::Cuda, EngineBackend::Vulkan, EngineBackend::Cpu]
            );
            assert_eq!(list[0].gpu_layers, FULL_OFFLOAD);
        }

        #[test]
        fn an_amd_or_intel_box_gets_vulkan_then_cpu() {
            let root = fake_root(&["win-cuda", "win-vulkan", "win-cpu"]);
            let list = ordered_without_force(
                root.path(),
                report(None, Some(16 * GIB), false, true),
                5 * GIB,
                None,
            );
            let backends: Vec<_> = list.iter().map(|c| c.backend).collect();
            assert_eq!(backends, vec![EngineBackend::Vulkan, EngineBackend::Cpu]);
        }

        #[test]
        fn a_card_without_its_driver_is_not_cuda() {
            // The card is present but nvcuda.dll does not load — a machine
            // freshly imaged, or a driver uninstalled. CUDA must not be tried.
            let root = fake_root(&["win-cuda", "win-vulkan", "win-cpu"]);
            let list = ordered_without_force(
                root.path(),
                report(Some(8 * GIB), Some(8 * GIB), false, true),
                5 * GIB,
                None,
            );
            assert_eq!(list[0].backend, EngineBackend::Vulkan);
        }

        #[test]
        fn integrated_graphics_with_no_dedicated_vram_runs_vulkan_without_offload() {
            // Integrated GPUs report (near-)zero DedicatedVideoMemory. The
            // Vulkan build still runs — prompt processing benefits — but the
            // weights stay in system RAM.
            let root = fake_root(&["win-vulkan", "win-cpu"]);
            let list = ordered_without_force(
                root.path(),
                report(None, Some(128 * 1024 * 1024), false, true),
                5 * GIB,
                None,
            );
            assert_eq!(list[0].backend, EngineBackend::Vulkan);
            assert_eq!(list[0].gpu_layers, 0);
        }

        #[test]
        fn a_machine_with_no_gpu_at_all_gets_cpu_only() {
            let root = fake_root(&["win-cuda", "win-vulkan", "win-cpu"]);
            let list =
                ordered_without_force(root.path(), report(None, None, false, false), 5 * GIB, None);
            let backends: Vec<_> = list.iter().map(|c| c.backend).collect();
            assert_eq!(backends, vec![EngineBackend::Cpu]);
        }

        #[test]
        fn a_missing_build_directory_is_skipped() {
            // Vulkan hardware present, but only cpu was installed.
            let root = fake_root(&["win-cpu"]);
            let list = ordered_without_force(
                root.path(),
                report(Some(8 * GIB), Some(8 * GIB), true, true),
                5 * GIB,
                None,
            );
            let backends: Vec<_> = list.iter().map(|c| c.backend).collect();
            assert_eq!(backends, vec![EngineBackend::Cpu]);
        }

        #[test]
        fn the_layer_override_beats_the_fit_rule() {
            let root = fake_root(&["win-vulkan", "win-cpu"]);
            let list = ordered_without_force(
                root.path(),
                report(None, Some(2 * GIB), false, true),
                9 * GIB,
                Some(17),
            );
            assert_eq!(list[0].gpu_layers, 17, "override must win even when the rule says 0");
        }
    }
}
