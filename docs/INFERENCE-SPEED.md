# Inference speed plan

Make the Server's inference faster on every device while it keeps nearly
every model. Build on llama.cpp, and take ideas and code from other
open-source runtimes. Research the code first, then build in layers, and
measure each step against the step before it. This is a plan, not an
implementation design.

## Where the speed comes from

- **Text output waits for memory.** For each token the device reads every
  active weight once, so the ceiling is memory bandwidth divided by the
  bytes read per token. llama.cpp reaches about 65-85% of the specified
  bandwidth on mid-range GPUs and Apple Pro chips, and less on the fastest
  GPUs, where the fixed cost of each token dominates
  ([CUDA](https://github.com/ggml-org/llama.cpp/discussions/15013),
  [Vulkan](https://github.com/ggml-org/llama.cpp/discussions/10879),
  [Apple](https://github.com/ggml-org/llama.cpp/discussions/4167)
  scoreboards).
- **Prompt reading waits for arithmetic.** llama.cpp uses about 25-30% of
  the INT8 tensor peak of consumer NVIDIA GPUs. Prompt reading, image
  generation, speech and embeddings gain most from better kernels.
- **Narrow engines win 1.5-4x by serving one model family on one chip
  family.**
  - Strata: one MoE family; a GPU cache of single hot experts, the CPU
    computing missed experts beside the GPU, and the model's own MTP drafts.
  - Magnitude: 7 families; kernel settings tuned on the device at first
    load, and a drafter for each model.
  - Actual's `e`: 2 models on Blackwell Ultra only; kernels for each model,
    a CUDA graph for each batch size, overlapped launches, and output that
    stays bitwise identical with and without drafts.
  - TensorFold: about 10 qualified model and platform pairs; parallel draft
    lanes, exact decoding rules and a contract every kernel must pass.
- **The largest general gains need no kernel work:**
  - Drafters: 1.5-3.2x text output on dense models in llama.cpp, but slower
    on MoE models with about 3B active weights.
  - The expert cache
    ([#29887](https://github.com/ggml-org/llama.cpp/pull/29887)): up to 2.5x
    on MoE models larger than graphics memory, but slower on PCIe 3.0.
  - Larger batches for MoE offload: 2.5-3.6x prompt reading.
  - Prompt cache reuse: about 1 s instead of 70-80 s to resume a 60K-token
    chat.
- **Tuning the settings of existing kernels gives little.** llama.cpp's
  Metal tuner ([#26570](https://github.com/ggml-org/llama.cpp/pull/26570))
  makes its kernel 1.41x faster but whole output only 11-18% faster at 32K
  context, and one table per chip family keeps 98.5% of the gain of one
  table per device.
- **Products with several engines route between them.** Actual tries its
  fast engines first and falls back to llama.cpp; Ollama and LM Studio pair
  llama.cpp with MLX.

## Rules

- The Server decides: which runtime, file, drafter and settings. A thin
  llama.cpp fork holds the engine changes, as a source of builds on the
  Runtime card. Every patch goes upstream and is deleted once upstream has
  it.
- Copy code only from permissive sources and keep their notices: llama.cpp
  (MIT), Strata (MIT since v0.1.16), TensorFold (Apache-2.0), ik_llama.cpp
  (MIT). Magnitude is Apache-2.0, but its engine manifests say `UNLICENSED`;
  copy its code only after its owner confirms in writing. From closed
  engines, take ideas only.
- Drafters, tuning tables, expert profiles and device facts are data.
  Nothing in code names a model or a fork.
- No change ships without a benchmark and a quality check against the build
  before it.

## Part 1: code research

Code reading at pinned commits, with file and line references and a go or
no-go for each item.

| #   | Question                                   | Code to read                                                                                                                                                                                                       | Result                                                                                                             |
| --- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| R0  | How does the Server drive llama.cpp today? | `load.rs`, `router.rs`, `fit.rs`, `engines.rs`, `runtime_catalog.rs`, `measurements.rs`, `model_settings.rs`, `huggingface.rs`, `telemetry.rs`                                                                     | A map of each place a change goes                                                                                  |
| R1  | What changed in llama.cpp after b10825?    | Router mode, `--fit`, the expert cache (#29887, #30112), drafter changes (#28715, #27694, #29226, #30257, #30506), Metal tables (#26570, #29075), the DFlash `target_layers` overflow, help text the Server parses | An upgrade checklist                                                                                               |
| R2  | Drafters                                   | `common/speculative.cpp`, the server's draft handling and counters, drafter discovery (#25811, #25989, #26458, #26814); TensorFold's lane rounds and exact rules; Strata's confidence-gated MTP and copy drafts    | A drafter catalogue format, header checks, a calibration method, ideas to port                                     |
| R3  | MoE expert placement                       | The #29887 cache; Strata's cache rule, warm start, CPU computing misses and its PCIe share; #20757, #28248, #25294, #30593                                                                                         | A better cache rule as a small patch; a verdict on splitting expert work between CPU and GPU in the ggml scheduler |
| R4  | Kernel settings tables and fusion          | The Metal tuner and its override hook; ggml-vulkan's tile tables and specialisation constants; ggml-cuda's MMQ settings; Magnitude's tuning method; ggml's fusion code and open fusion pull requests               | A tuner design for Vulkan tables per GPU family; fusion candidates                                                 |
| R5  | Verification                               | TensorFold's kernel contract and exact rules; `test-backend-ops`; `llama-perplexity --kl-divergence`; Magnitude's precision rule; whether llama.cpp output depends on batch size                                   | The quality gate: procedure and thresholds                                                                         |
| R6  | Device table and speed forecast            | `fit.rs`, the internals of `--fit`, Magnitude's hardware notes, public bandwidth figures for each SKU                                                                                                              | A table format and a forecast checked against `measurements.jsonl`                                                 |
| R7  | The other runtimes                         | whisper.cpp's Vulkan build and release workflow, sherpa-onnx's GPU providers, stable-diffusion.cpp's ggml patches and device probes                                                                                | Build recipes for our own CI                                                                                       |
| R8  | Licences and security                      | Every source above and the drafter files                                                                                                                                                                           | An allowed list and the notices to keep                                                                            |

### Results (2026-10-18)

Read at llama.cpp b10825 and b11719 (`5aeac37a3`), Strata `296b59d`,
TensorFold `9ccf472` and Magnitude `1f54d5b`. Nothing was measured on a GPU.

| #   | Verdict                                                                                                                                                                                                                   | Findings                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R0  | Go                                                                                                                                                                                                                        | Every load passes one path in `state.rs`; `router.rs` writes the presets and `fit.rs` plans the memory. The Server chooses nothing automatically. Completion records hold no build, settings or draft counts, and `server.rs` drops `draft_n` and `draft_n_accepted`. The fit estimate leaves out the drafter. A model belongs to exactly one runtime kind, so a fallback runtime needs a change of structure.                                                                                                                                                                                                                                                              |
| R1  | Go: pin b11719                                                                                                                                                                                                            | No option, endpoint, help line or archive name the Server uses has changed. b11719 has the expert cache (b11480, more than one GPU from b11507), every drafter fix, the Vulkan AMD fix (#30468) and the CUDA pinned-memory fix (#30449). The DFlash `target_layers` overflow is still on master (`src/models/dflash.cpp:54`, `common/speculative.cpp:1043`).                                                                                                                                                                                                                                                                                                                |
| R2  | Go, with conditions                                                                                                                                                                                                       | Every drafter verifies by sampling the target's own token and matching it; rejection sampling covers draft-simple and MTP only. A wrong drafter can crash llama-server, and a drafter that fails setup leaves drafting off without a message, so the Server checks each drafter's header before load. Per-request draft settings exist but are compiled out (`#if 0` in `server-schema.cpp`); a small patch lets calibration run without a reload. The licence tag of a sidecar repository describes the target, not the drafter.                                                                                                                                           |
| R3  | Go for the guarded cache and the CPU for misses; later for one layer on both                                                                                                                                              | The upstream cache is a plain LRU that uploads every miss, for batches of 32 tokens or fewer. Too few slots make it evict its own experts, and it fails at load on Vulkan (#30697). Fork patches: decayed frequency with an admission margin (about 250 lines), a warm-start profile keyed by the file hash (about 200), and the CPU computing the missed experts after the GPU (about 700-900). The CPU and GPU on one layer at the same time is blocked in the ggml scheduler and adds about 10-30% over that.                                                                                                                                                            |
| R4  | Go for Vulkan tables and fusion; no-go for CUDA and CPU tables                                                                                                                                                            | Every Vulkan value is a hand edit tested on one card, and several were reverted for one driver. The tuner extends `tools/tuning` with the Metal tuner's "no slower at any point" rule (about 1,500-1,700 lines); the hook in ggml is about 500-650. Upstream compiles its tables in, so a loader for table files may stay in the fork. Fusion order: FFN gate, up and GLU on Vulkan and Metal; norm, RoPE and KV write on Metal; the residual add inside RMS norm on every backend; fusion counters for Vulkan.                                                                                                                                                             |
| R5  | Go for the gate; no-go for promising exact output                                                                                                                                                                         | Level 1 runs `test-backend-ops` on the real operation shapes of the bench models. Level 2 runs `llama-perplexity --kl-divergence` against the default build, with the gap between `-ub 1` and `-ub 512` as the noise yardstick Y and a bar of 4·Y, at most 2.5e-4 mean KLD. Level 3 measures KL and top-token agreement against the reference build, greedy transcripts that may part only at near-ties, and task sets for options that lose precision. llama.cpp output depends on the number of rows, the KV length and the thread count (#27407), so drafted against undrafted output is a measured rate. Release archives lack `test-backend-ops`, so our CI builds it. |
| R6  | Go for output forecasts; prompt forecasts on Vulkan and ROCm need a measurement                                                                                                                                           | `1/tg = n_layer·τ + bytes/(e·BW)`, fitted on 194 scoreboard points: median error 5.9%, p90 20%. With two short runs on the device the median error is 1.8%. The Server lacks bandwidth, PCIe link, PCI ids and the tensor types that give bytes per token (`gguf.rs` drops them).                                                                                                                                                                                                                                                                                                                                                                                           |
| R7  | Go for whisper.cpp and stable-diffusion.cpp; no-go for new sherpa-onnx builds                                                                                                                                             | whisper.cpp publishes no Vulkan, Linux GPU or macOS command-line build, so CI builds three (Vulkan for Windows and Linux, Metal for macOS), and the Server stops passing `-ng` and gives transcription a graphics budget. sherpa-onnx on CUDA needs a CUDA runtime and cuDNN the person installs. Newer stable-diffusion.cpp builds take `--auto-fit on\|off`, so `sd.rs` changes with the pin; their Linux builds need glibc 2.38.                                                                                                                                                                                                                                         |
| R8  | Allowed: llama.cpp, whisper.cpp, stable-diffusion.cpp and ggml (MIT); Strata from v0.1.16 (MIT, with its copyright line); TensorFold (Apache-2.0, with its `NOTICE` and a statement of changes); Magnitude for ideas only | Out until checked: CC-BY-NC-ND drafters (GLM-5.3 DFlash2), drafters with no licence tag, and code from unmerged pull requests (#30594). sherpa-onnx's speech synthesis links espeak-ng (GPL-3.0), which `THIRD-PARTY-NOTICES.md` does not list.                                                                                                                                                                                                                                                                                                                                                                                                                             |

## Part 2: implementation

### A. Benchmark and quality tool

A `hearthd bench` command, a tool a person runs. Its records use the format
of `measurements.jsonl`.

- **Models**, one of each kind: a small dense model, a mid dense model, an
  MoE model with few active weights, an MoE model larger than graphics
  memory, a hybrid Mamba model, a vision model, an embedding model, Whisper
  large-v3-turbo and one image model.
- **Workloads**: prompts of 512, 4K and 32K tokens; output at 0, 4K and 32K
  context; code, chat, prose and one other language; 1, 4 and 8 parallel
  requests; a resumed long chat.
- **Measurements**: prompt tokens per second, output tokens per second, time
  to first token, peak memory, the share of the bandwidth ceiling reached,
  draft acceptance and expert-cache hits.
- **Quality**: the three levels of R5; the rates at which drafted output
  differs from undrafted output and a parallel stream from its solo run;
  parts of GSM8K and HumanEval for options that lose precision.
- **Method**: five runs with median and spread, a temperature check before
  each run, build hashes and a machine fingerprint with every record, and an
  A/B against upstream llama.cpp at the same commit. Where possible, the
  best other engine on the same machine is the bar.
- **Hardware**: NVIDIA RTX 30, 40 and 50 on Windows and Linux; AMD RDNA3 and
  RDNA4; Intel Arc; Apple M base, Pro or Max, and M5; a Snapdragon X laptop.

A change ships only if its median is at least 5% faster on its target
device class, no class is more than 2% slower, and the quality gate passes.
A change that fails is deleted.

### Steps

| Step                                              | Work                                                                                                                                                                                                                                                                                                                                                                                                                                | Where                                                                                                                           | Expected gain                                                                                                     | Size            |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------- |
| B. Decisions in the Server                        | Automatic drafter (catalogue as data, header check, calibration, automatic off); q8_0 KV, larger batches for MoE offload, prompt cache and saved slots per conversation; backend chosen by measurement; device table and speed forecast                                                                                                                                                                                             | `load.rs`, `model_settings.rs`, `huggingface.rs`, `fit.rs`, the release's drafter catalogue                                     | 1.5-3x output on dense models with drafters; 2.5x prompt reading for MoE offload; about 1 s to resume a long chat | Medium          |
| C. Upgrade                                        | llama.cpp b11719; the expert cache with guards (Windows CUDA and Linux ROCm builds, one GPU, no unified memory, a hit rate above 1 − PCIe speed ÷ CPU expert speed, enough slots for every cached layer, inside the memory plan); a header check that refuses unsafe drafters; whisper.cpp b5454 with our own Vulkan and Metal builds and a GPU path for transcription; the newer stable-diffusion.cpp with the `--auto-fit` change | `engine-set.json`, `fit.rs`, `router.rs`, `gguf.rs`, `audio.rs`, `sd.rs`, the release CI                                        | Up to 2.5x on large MoE; 30-40x for speech on a GPU                                                               | Small to medium |
| D. Thin fork                                      | Strata's expert-cache rule (decayed frequency, admission margin, warm start); the CPU computing missed experts after the GPU; per-request draft settings; the DFlash overflow fix; Vulkan tables per GPU family and their tuner; a kernel contract for every changed kernel; fusion of common blocks; each patch sent upstream                                                                                                      | The fork and our own builds for every backend                                                                                   | More expert-cache hits, and no loss on slow PCIe links; 1.1-1.4x prompt reading                                   | Large           |
| E. Fast runtimes behind the router                | A capability probe for each runtime and a fallback to llama.cpp; TensorFold first, for its qualified models                                                                                                                                                                                                                                                                                                                         | `engines.rs`, `runtime_catalog.rs`, `engine-set.json`, and the model's runtime kind; a new kind of runtime comes with a release | Output near the best engines for the most used models                                                             | Medium          |
| F. Deep work, only if the measurements justify it | The CPU and GPU on one layer at the same time; an SSD tier for experts; a tuner at first load; a mode with output independent of batch size                                                                                                                                                                                                                                                                                         | The fork, in the ggml scheduler                                                                                                 | 10-30% more than step D for large MoE; exact output                                                               | Very large      |

The expected gains are estimates from published measurements; step A
replaces them with our own.

## Open decisions

- Which devices run the benchmarks, and who runs them.
- Who owns and maintains the fork, and whether the release CI builds every
  backend.
- Whether the weekly performance reports carry benchmark results, to build
  a table of the fastest settings for each device.
- Which options that lose precision are on by default.
- Which fast runtimes come in, and when.
- Whether `integration-tests/` gets tests for the router fallback and the
  drafter choice.
- Whether `hearthd bench` drives the person's running Server or runs on its
  own data root and port, which keeps its records out of the person's
  measurements and reports.
- Whether the Server downloads drafters (0.5-3 GB) and runtime builds by
  itself or asks first, and who converts and hosts drafters that nobody
  publishes.
- Whether automatic choices appear in the settings document, which changes
  the contract.
- Whether a loader for Vulkan table files stays in the fork if upstream
  refuses it.
- Whether runtimes must run on Linux systems with glibc older than 2.38.
- How the speech packs handle espeak-ng's GPL-3.0.
