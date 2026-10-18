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
- **Quality**: KL divergence and top-token agreement against the reference
  build; drafted output equal to undrafted output and each parallel stream
  equal to its solo run; parts of GSM8K and HumanEval for options that lose
  precision.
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

| Step                                              | Work                                                                                                                                                                                                                                    | Where                                                                                             | Expected gain                                                                                                     | Size            |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------- |
| B. Decisions in the Server                        | Automatic drafter (catalogue as data, header check, calibration, automatic off); q8_0 KV, larger batches for MoE offload, prompt cache and saved slots per conversation; backend chosen by measurement; device table and speed forecast | `load.rs`, `model_settings.rs`, `huggingface.rs`, `fit.rs`, the release's drafter catalogue       | 1.5-3x output on dense models with drafters; 2.5x prompt reading for MoE offload; about 1 s to resume a long chat | Medium          |
| C. Upgrade                                        | llama.cpp past 2026-10-08; the expert cache with guards (off on unified memory and PCIe 3.0, enough slots for a batch); whisper.cpp b5454 or later with our own Vulkan build                                                            | `engine-set.json`, `fit.rs`, `router.rs`, the release CI                                          | Up to 2.5x on large MoE; 30-40x for speech on a GPU                                                               | Small to medium |
| D. Thin fork                                      | Strata's expert-cache rule (decayed frequency, warm start, admission on a second miss); Vulkan tables per GPU family and their tuner; a kernel contract for every changed kernel; fusion of common blocks; each patch sent upstream     | The fork and our own builds for every backend                                                     | 8-15 points more expert-cache hits; 1.1-1.4x prompt reading                                                       | Large           |
| E. Fast runtimes behind the router                | A capability probe for each runtime and a fallback to llama.cpp; TensorFold first, for its qualified models                                                                                                                             | `engines.rs`, `runtime_catalog.rs`, `engine-set.json`; a new kind of runtime comes with a release | Output near the best engines for the most used models                                                             | Medium          |
| F. Deep work, only if the measurements justify it | The CPU computing missed experts beside the GPU; an SSD tier for experts; a tuner at first load                                                                                                                                         | The fork, in the ggml scheduler                                                                   | Up to 2-4x more for large MoE on 12-24 GB cards                                                                   | Very large      |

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
