# 05 The Server and the Providers page

Owner items: S24, S39. Issues: #69, #70, #71, #77, #96. Backlog: B8 (the local
half), B32.

The rewrite did not touch the inference Server. This rework touches it where
the platform's product needs it: load progress, error words, thinking
control, and models found on disk. `packages/contract` and
`apps/inference/hearthd/src/contract.rs` change in the same commit.

## 1 hearthd: loads that the platform can follow

1. **Load progress.** hearthd reads the load fraction from llama-server's
   `/models/sse` into `RouterModel.progress` (`router.rs:446-458`) and never
   sends it. The `model/residency` frame gets an optional `load` fraction,
   sent as it changes (`contract.rs:210`, `packages/contract/src/control.ts:180`).
   hearthp passes it on (`04-platform.md` §9).
2. **No global lock during a load.** `ensure_loaded` holds the `residency`
   mutex for a whole load (`state.rs:1131-1195`), and `serve` takes it even
   for a resident model (`:1273-1276`), so during a 27B load the reviewer,
   titles and compaction on the utility card wait, and Auto refuses every
   command. `serve` gets a fast path for a resident model, and the lock is
   not held across `router.load`.
3. **Error words for a file the runtime cannot load.** Today the person sees
   "failed to load (exit code 1)". The router's child output is read for the
   cause: a tensor type the selected build does not know ("invalid ggml type
   143") becomes "This model needs a llama.cpp build that supports its
   format. Select a build that does on the Runtime page." Other causes keep
   the last line of the child's output.
4. **Progress for every job kind** (decision D32). Image renders
   (`sd.rs`) and music (`music.rs`, through the Python worker) report a
   fraction today. Transcription reads whisper.cpp's printed progress
   (`--print-progress`); speech reports the share of sentences done. The
   platform shows a percentage for every job.
5. **Thinking off on request.** `reasoning_effort: "none"` becomes
   `chat_template_kwargs.enable_thinking = false` when the template can think
   (`gguf.rs:341-358` detects it) and the request sets no value.

## 2 hearthd: models found on disk

S24 **(report: providers-detection)**. Atomic Chat does not look for other
llama.cpp installs; it finds model files on disk (LM Studio's folder,
Ollama's manifests and blobs, and more) and runs each file in place with its
own llama.cpp, without a copy. Each found model is an ordinary row of its
runtime with all the runtime's settings and a badge naming where it came
from. This PC has proof: Atomic Chat ran the LM Studio file
`…\.lmstudio\models\lmstudio-community\Qwen3-VL-4B-Instruct-GGUF\…Q4_K_M.gguf`
that way.

Hearthscale does the same in the Server, because the files are on the
Server's machine and the curated runtime must run them (decision D18: this
section and §3). Model settings stay in the Server window only (§4).

1. **Scan** (`hearthd/src/found.rs`): at start, on `POST /local/models/rescan`,
   and when the platform asks for the catalogue after the Providers page
   opens.
   - LM Studio: the home is the content of `~/.lmstudio-home-pointer`, else
     `~/.lmstudio`; the folder is `settings.json`'s `downloadsFolder`, else
     `<home>/models`; walk `<publisher>/<repo>/*.gguf`; a projector pairs by
     folder; shard sets fold to their first shard (`local_import::shards()`);
     `local_import::task()` classifies and refuses what it refuses today
     (both become `pub(crate)`).
   - Ollama: `OLLAMA_MODELS`, else `~/.ollama/models`; each manifest's model
     layer (and projector layer) maps to `blobs/sha256-<hex>`; the header is
     read with `gguf::inspect`. No links are written into Ollama's folder.
   - Also the Hugging Face cache (`HF_HUB_CACHE`, else
     `~/.cache/huggingface/hub`), llama.cpp's own download cache
     (`LLAMA_CACHE`, else the OS cache folder's `llama.cpp`), Jan's models
     folder, GPT4All's models folder and Msty's models folder, each with the
     same GGUF walk (decision D19). A found row names its place.
2. **The library references outside files.** `file_path(id, file)` becomes
   `file_path(record, file)`, which resolves a found record against its own
   folder. A found record needs no `sha256` (the bytes belong to another app
   and can change). Found rows are derived at each scan and not written as
   `model.json`; when the other app deletes the file, the row goes at the next
   scan. Per-model settings stay in `model-settings.json` under the row's id,
   so a model that comes back keeps them.
3. Found rows never count in the library size, the space check or the
   "unused" clean-up. Load, unload, pin and settings work as for any row.
   Delete refuses in words that name the place ("Remove it in LM
   Studio") (decision D19).
4. `CatalogModel.foundIn?: "lmstudio" | "ollama"` in both contract sides;
   `ModelCard.foundIn?` in the platform's.
5. On Windows a loaded file cannot be deleted by the other app; the Server
   window says to unload it first.
6. A GGUF that only Ollama's own engine loads fails at load with the words
   of §1.3; nothing guesses in advance.
7. The scan is always on; the Server window has no switch for it
   (decision D50).
8. The first run does not use a found model: onboarding offers its download
   as today, and a found model shows in the picker beside it (decision
   D52).
9. A file the person imports by hand in the Server window is still copied
   into the library; only the scanned folders run in place (decision D53).

## 3 hearthp: the other apps' servers

The existing HTTP providers stay, fixed:

1. LM Studio's base URL comes from its config
   (`<home>/.internal/http-server-config.json`: `networkInterface`, `port`);
   on this PC that is port 1235, and Hearthscale asks 1234 today.
2. An installed app whose server does not run gets a row with the status
   "Installed, not running" and one sentence on what to do. The row can then
   take a base URL override (today `update()` refuses a row that does not
   exist, so the port could never be corrected).
3. The probes run in parallel (today 2 × 500 ms per `GET /providers` while
   both are absent).
4. No Start button: Hearthscale never starts another app (decision D20).

## 4 The Providers page

- **This device** lists the device's models, read only: name, size,
  quantization, state, and the found badge (`BrandMark` for LM Studio or
  Ollama). Model settings are the Server window's alone (decision D18): when
  the Server runs on this computer, a row's "Settings in the Server" opens
  the Server window at that model (`showServer` in the preload); for a
  Server on another device the list is read only. Apps choose which model
  they run (`models.complete`, `models.for`); they never change the
  Server's settings.
- **Runtimes on this computer** always shows when a runtime row exists, with
  its message ("LM Studio is installed. Its server is not running."). A file
  that shows under This device (run by Hearthscale) and under LM Studio (run
  by LM Studio) is named per place: "run by Hearthscale", "run by LM
  Studio" (decision D19).
- The add form uses left-aligned `TextInput`s and plain words; known
  services are listed by name first (#71).
- "Default" rows show "Automatic (Qwen3 4B)" from the daemon's `effective`
  (`04-platform.md` §8).
- The model list shows display names, never file names (#69); the label of
  a hub download names its quantization.

## 5 The test model

S39: the owner wants tool calling tested on `Ternary-Bonsai-2-27B`.

Measured on 2026-09-25:

- The file uses a ternary tensor type that upstream llama.cpp does not know:
  the selected CUDA build b11076 refuses it ("invalid ggml type 143").
- The PrismML build (`llama.cpp-prism-b10709`, Vulkan, installed) loads it
  in 12 s. The file is 5.9 GB with a 0.9 GB vision projector, so it fits the
  RTX 3080's 10 GB. The Server's record gives it vision, tools, reasoning
  and a 262k context.
- The Server runs one selected build per runtime family (decided: a fork is
  a source of builds for its family). So the 27B runs only when the PrismML
  build is the family's selection, and then that build runs every chat model
  on this PC.
- The prism build has a known defect: an optional string property before
  another property in a tool schema breaks the tool-call JSON (backlog B33).
  The core tools keep their strings required or last. App tools may not.

This PC's llama.cpp selection is the PrismML build, and Ternary-Bonsai-2-27B
is the chat model for every check (decision D21). With no utility model set,
it also reviews commands, names sessions and compacts (`04-platform.md` §8).
This is a setting of this PC; nothing in code names the fork or the model. B33 gets no workaround in the platform (decision D22): it is
a runtime defect of a fork build.

A repair done on 2026-09-25: the install test of the rewrite had reset the
Server's record of runtime choices (`inference/engines/engines.json`): the
PrismML fork repository was gone and the llama.cpp selection had moved from
CUDA 13.4 b11076 to Vulkan b10825. The selection, the forks and the wanted
list were restored from the copy set aside then; the post-test record is
kept as `engines.after-install-test.json`.

## 6 What stays out

- Ollama and LM Studio as running providers are checked on this PC (both are
  installed); an OpenAI-compatible key and a second machine stay in the
  backlog.
- The Server window's own pages are not reworked beyond the shared settings
  component and the " · " sweep.
