# Codebase digest: `hearthd` (the Rust inference daemon) and its shell

Research date: 2026-09-05. Branch `feat/greenfield`, HEAD `f7fbde2`. Nothing in the repository was modified.

Sources read in full: every file under `apps/inference/hearthd/src/` (16 files), `apps/inference/hearthd/manifest.json`, `apps/inference/hearthd/Cargo.toml`, `apps/inference/Cargo.toml`, `apps/inference/README.md`, `apps/inference/shell/src/main.rs`, `apps/inference/shell/tauri.conf.json`, `apps/inference/shell/ui/src/{main,App,plugins}.tsx`, `packages/contract/src/{index,control,generation}.ts`, `packages/platform/src/inference.ts`, the inference parts of `packages/platform/src/{boot,server,apps}.ts`, `packages/agent/src/{types.ts,tools/image.ts}`, `apps/desktop/src/renderer/src/shell/Shell.tsx` (model chip), `apps/desktop/src/renderer/src/shell/settings/pages/Providers.tsx`, and the canon (`AGENTS.md`, `docs/archive/PLATFORM.md` §1, §2, §3, §6, §10, §11, §12, §13, §14, §16, §17; `docs/archive/DESKTOP.md` §1, Slices 2, 6, 11, §4; `docs/SOMEDAY.md`). All paths below are relative to `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale\`.

---

## 1. What the canon decides about hearthd

These quotes bind the topic. Everything not quoted here is open.

**PLATFORM.md §1 (lines 45-61)** — the process split and the downloads:

> | The inference daemon | `hearthd` | Models, engines, downloads, residency; the inference contract over loopback and iroh |
>
> The **desktop app** download is the client plus `hearthp`. The **server app** download is `hearthd` plus its own dashboard UI (its own process, its own tray icon). The default download bundles both, presented as one app: 99% of people never learn that three programs exist. An icon in the desktop's top row, beside help, opens the server app's dashboard.

**PLATFORM.md §1 (line 32-33)**: "They do not pick models, quantizations or context sizes; they install one app and it works."

**PLATFORM.md §2 rule 1 (lines 101-104)**: "Inference and action are separate concerns. Where a model runs is a capacity question; what a model may do is an authority question. Providing compute never grants control. A model's tool-call output is output format, never authority; `hearthd` never executes a tool."

**PLATFORM.md §3.3 (lines 207-216)** — supervision: "Where the server app is installed it owns `hearthd` the same way: it probes the well-known loopback port, attaches to a live daemon and otherwise spawns and owns it, and its tray Quit is the deliberate stop. The desktop client supervises `hearthd` only where the server app is absent. ... each tray names the program it stops — 'Quit Hearthscale (platform)', 'Quit Hearthscale (inference)'."

**PLATFORM.md §3.5 (lines 253-256)** — install paths: programs to `%LOCALAPPDATA%\Programs\Hearthscale\{Client,Platform,Inference}`, data roots to `%LOCALAPPDATA%\Hearthscale\{client,platform,inference}`. Onboarding "carries, in order: the data-root location check, the elevated Windows sandbox step with its opt-out, self-pairing of the supervising desktop, the model-bundle choice, and the chat app's enable card."

**PLATFORM.md §10 Inference (lines 1715-1779)**, quoted in full where it binds:

> Apps reach models through `ctx.models` and nothing else. There is no provider registration API ...
>
> - **The core holds one `InferenceProvider` per configured inference client** and the model catalog from `hearthd`'s control API. An agent names a **role** (`chat`, `utility`) or a model the app itself declared; the core resolves it. Today the renderer fetches the bundle from `127.0.0.1:7283` itself; that becomes the core-owned model list on `GET /hello` and the relayed `GET /inference/*` routes, so the client is a pure platform client even when `hearthd` is remote.
> - **Loopback now, iroh with pairing.** On one machine `hearthd` is reached on its well-known loopback port. On another machine the platform is a requester of `hearthd` exactly like any device: it dials by endpoint id, is approved once on `hearthd`'s machine through `hearthd`'s own grant flow, and speaks the identical contract inside an iroh stream.
> - **A model stream has an idle deadline.** ... Sixty seconds with no progress signal — a chunk or a prefill heartbeat — aborts the request ... Context overflow is a structured code the compact-and-retry-once path keys on, never a match on the upstream's prose. The context length used by budgets is the engine's effective value, never the catalog's claim.
> - **Where a turn's inference runs is known before it runs.** The resolved provider id is on every turn before the first token, and a cloud provider carries `location: 'cloud'` in the model list ...
> - **`model/residency`** on the event stream carries load state, so a surface can draw the loading state a model swap costs on consumer hardware.
> - **App-declared models are second-class on purpose**: namespaced `app:<id>/<model>`, never router targets, requested only by the declaring app, sha256-verified by `hearthd`'s downloader, counted by its residency planner. **App-declared cloud providers** are declarations; the key travels from any paired surface to the inference machine's keychain over a write-only route the inference project owns, and `hearthp` holds only the reference it returns ...
> - Bring-your-own-model is tolerated, not supported: nothing breaks when a technical user swaps a file, and there is no UI for it.
> - **Prompt caching** matters more than throughput on a personal machine ... The generation request carries a stable session key so `hearthd` can pin a session to an engine slot; the mechanism is `hearthd`'s.
> - **The router, split.** Role resolution is the core's; the residency plan and the prompt cache are `hearthd`'s. The core names a role and never an engine, a file or a slot.
> - Voice is a v0.5 capability ... Embeddings — per model on `llama-server` or one resident small model — are decided with the first memory work.

**PLATFORM.md §6.3 (line 768, 771)**: platform routes `GET /inference/health`, `GET /inference/models`, `GET /inference/usage` "(relayed from `hearthd`, §10)"; `POST /v1/chat/completions`, `GET /v1/models` on `hearthp`, "authenticated like every route, it runs no tools and creates no session. The committed public host `api.hearthscale.com/v1` is struck."

**PLATFORM.md §12 (lines 1894-1896)**: "Model resolution from the bundle moves to the core. ... The renderer's direct `hearthd` fetches and its `controlUrl` hand-out go."

**PLATFORM.md §13 Build status (lines 1984-1986)**: "**The §10 remote engine.** `boot.ts` reads `<data>/inference.json` and dials a remote `hearthd` over iroh when it names one, but nothing writes that file; exercising it needs a second machine or GPU box."

**PLATFORM.md §14 Open (lines 2167-2189)** — the inference items still open: "Reference machines and tier-bundle contents; the router taxonomy — the inference project's, with the router app." / "Embeddings: per model or one resident small model." / "Autostart defaults for both daemons; the user-visible download names ('the server app' is a placeholder)." / "The server app's UI stack (Tauri today)."

**PLATFORM.md §17 (reversed)**: "**Plugins load in-process through `require`.** Replaced by one forked host per app and one renderer realm per app."

**SOMEDAY.md "Inference" (lines 175-184)**, in full:

> Owned by the inference project when it resumes; recorded here so the options and their triggers are not lost.
>
> **Datacenter engines** (vLLM, SGLang) for the enterprise GPU-server shape only; **MLX** on Apple Silicon if it measurably beats llama.cpp's Metal backend on the mid tier's reference machine; a **1–4B thin-laptop tier** if demand shows up; **detecting and tunneling existing runtimes** (Ollama, LM Studio) rather than shipping our own engine.

**SOMEDAY.md "Product" (lines 149-152)**: "**A first-party cloud model offering** inside the bundle ... strictly opt-in and visibly separate if it ever exists".

**SOMEDAY.md "Record" (line 195)**: "Voice and image generation were once a second person's workstream (2026-08). The build has been solo since 2026-08-16."

**DESKTOP.md** Slice 2 (line 245): "The `Providers` page stays read-only." Slice 6 (line 541): "hearthd resolves the same two folders" (colourways). Slice 11 (lines 821-824): "Runs after the reply, not in parallel — the inference plane is one engine and a second completion competes with the user's turn."

**apps/inference/README.md (lines 3-7)**: the inference plane "is shelved while the platform is rebuilt; only its contract matters to the platform."

---

## 2. Process model and startup

Two binaries share one library crate. `hearthd/src/lib.rs` exposes 14 modules; `hearthd/Cargo.toml` declares both `[lib] hearthd` and `[[bin]] hearthd`. The Tauri shell (`apps/inference/shell`, package `hearthscale-inference`) depends on `hearthd = { path = "../hearthd" }` and embeds the daemon in-process.

**CLI binary** — `hearthd/src/main.rs:6-41` (`Cli`, `Command`): `run` (default), `id [--client]`, `grant <endpoint_id>`, `revoke <endpoint_id>`, `grants`, `hello [--node <id>]`, `chat [--node <id>] [--model qwen3-4b] <prompt>`. `main()` (43-94) sets `tracing_subscriber::fmt()` with env filter default `hearthd=info` (stdout only, no file), calls `paths::ensure_dirs()`, and for `Run` awaits `daemon::start(None)` then `ctrl_c` or `state.quit`, then `daemon.shutdown()`.

**Daemon assembly** — `hearthd/src/daemon.rs`:
- `pub struct Daemon { state: SharedState, endpoint: iroh::Endpoint }` (line 10).
- `pub async fn start(consent: Option<ConsentTx>) -> Result<Daemon>` (17-58): `ensure_dirs`, `probe::probe()`, `iroh_srv::secret_key()`, `manifest::load()`, `AppState::new`, `start_downloads`, build `server::router` and merge `server::local_router` with `CorsLayer::permissive()` (lines 31-34), bind `127.0.0.1:7283` (36-43; the error text "cannot bind port 7283: … — is another hearthd already running?" is the only single-instance detection), `iroh_srv::bind(key)`, spawn `iroh_srv::serve` and `axum::serve`.
- `shutdown()` (61-65): `state.shutdown()` then `endpoint.close()`.
- `start_downloads` (70-121): marks every manifest model `Slot::Downloading`; spawns one task that runs `engine::ensure_installed` then `sd::ensure_installed` and on success sets `engine_ready = true` (80-89; failure is only logged); spawns one download task per model (92-121) that writes progress into `state.downloads` every chunk, logs every 200 MB, and on success sets `Slot::Cold` and removes the progress entry.

**Tauri shell** — `apps/inference/shell/src/main.rs`: `static DAEMON: OnceLock<Daemon>` (16). `setup` (29-85) creates an `mpsc::channel(4)` consent channel, spawns `answer_consent` (native `rfd` Yes/No dialog, 107-124), starts `hearthd::daemon::start(Some(consent_tx))`, and on the `quit` notify shuts down and calls `handle.exit(0)` (40-44). Failure to start shows an `rfd` error dialog and exits 1 (46-53). A tray icon (`TRAY_ID = "hearthscale"`, 65-72) with menu items Open / status lines / "Copy endpoint id" / Quit; `refresh_tray` (152-222) rebuilds the menu every 3 s from `state.statuses()` and `download_progress()`, labels image-role models "on demand" (165-169), and sets the tooltip "Hearthscale Inference — N model(s) running". Window close hides the window (`prevent_close`, 86-93). `tauri.conf.json`: one window 860×680 (min 680×480), `csp: null`, `bundle.active: false` (no installer artifact is produced), `frontendDist: ui/dist`. Release builds use `windows_subsystem = "windows"` (line 5), so stdout tracing has no destination in the shipped shell.

**Pinned crates** (`Cargo.lock`): iroh 1.0.3, tauri 2.11.5, axum 0.8.9, keyring 3.6.3.

---

## 3. On-disk layout (`hearthd/src/paths.rs`)

- `data_dir()` = `%LOCALAPPDATA%\Hearthscale\inference` (7-11; `expect("LOCALAPPDATA is set")` panics on non-Windows).
- `models_dir()` = `…\inference\models` (13); `engines_dir()` = `…\inference\engines` (29).
- `shared_dir()` = `%LOCALAPPDATA%\Hearthscale\shared` (19-23); `plugins_dir()` = `…\shared\plugins` (25).
- `secret_key_file()` = `…\inference\device.key` (33); `client_key_file()` = `…\inference\client.key` (39); `grants_file()` = `…\inference\grants.json` (43).
- `link.rs:17` adds `…\inference\device-token.json`; `server.rs:389` reads `…\inference\appearance.json`.
- Engines land in `engines\llama-b10453-{cuda|vulkan}\` (`engine.rs:39-45`) and `engines\sd-master-820-de298c2-cuda\` (`sd.rs:32-34`).

---

## 4. The contract, two mirrors

TypeScript canon: `packages/contract/src/control.ts` and `generation.ts`; Rust mirror: `hearthd/src/contract.rs` (header: "The TS package is the canonical statement of the shapes; the two are kept in sync by hand, loudly"). `AGENTS.md` Conventions: "Change both sides in the same commit, or they drift silently."

Constants (both sides): `CONTRACT_VERSION = "0.1.0"` (`contract.rs:6`, `index.ts:9`), `LOOPBACK_PORT = 7283` (`contract.rs:10`, `index.ts:13`), `IROH_ALPN = "hearthscale/contract/0"` (`contract.rs:13`, `index.ts:16`).

| Type | TS (`control.ts`) | Rust (`contract.rs`) | Drift |
| --- | --- | --- | --- |
| `HelloRequest { contractVersion }` | 11-13 | 15-19 | none |
| `HelloResponse { contractVersion, outdated? }` | 15-21 | 21-28 | TS doc: set when requester is *older*; Rust sets it whenever majors *differ* (`server.rs:56-57`) |
| `TierBundle { tier, version, models }` | 24-30 | 30-36 | none |
| `ModelInfo { id, name, role, toolCallFormat, contextLength, location? }` | 32-46 | 38-52 | TS `toolCallFormat: 'native' \| 'generic' \| 'none'`, `location?: 'cloud'`; Rust both `String` |
| `ModelLoadState = cold \| loading \| resident` | 50 | 54-62 | none |
| `ModelStatus { id, state, progress? }` | 52-57 | 64-69 | **Rust has no `progress`**; nothing sends or reads it |
| `DownloadProgress { modelId, receivedBytes, totalBytes }` | 59-63 | 71-77 | none |
| `HealthStatus { ok, detail? }` | 65-69 | 79-85 | none |

`generation.ts` (1-12) claims routes "`/v1/chat/completions`, `/v1/models`, `/v1/embeddings`, `/v1/images/generations`, `/v1/audio/*`"; hearthd serves only the first, second and fourth. `ChatCompletionRequest { model, messages, tools? }` (32-37); `ImageGenerationRequest { prompt }` (46-48) — Rust `ImageRequest` additionally accepts `model?` and `size?` (`server.rs:305-312`). `ChatCompletionChunk { id, model, delta, finishReason? }` (55-60). No usage, cancellation or embeddings shape exists on either side, although `packages/contract/README.md` lists "usage, cancellation" under Control.

App-side declarations: `packages/contract/src/app.ts` `AppModel { id, url, sha256, bytes, engine, contextLength, vramBytes, name?, toolCallFormat? }` (~106-115) and `AppProvider { id, baseUrl, keyRef, models[] }` (~120-125). PLATFORM §7.2 row: "`models`, `providers` — as the inference contract defines — Declarative; the inference plane resolves them; a key never enters the manifest."

---

## 5. HTTP routes

### 5.1 Contract router — served on loopback **and** to every granted iroh peer (`server.rs:18-34`)

| Route | Handler (line) | Request | Response |
| --- | --- | --- | --- |
| `POST /hello` | `hello` 55-68 | `{contractVersion}` | `{contractVersion:"0.1.0", outdated?: string}` |
| `GET /control/bundle` | `bundle` 73-99 | — | `TierBundle`; rescans plugins first; appends plugin models (role `"plugin"`) and cloud models `id: "cloud:<provider>/<model>"`, `name: "<provider> · <model>"`, `role: "cloud"`, `contextLength: 0`, `location: "cloud"` |
| `GET /control/models` | `models` 175-177 | — | `ModelStatus[]` for curated + plugin models (cloud models excluded) |
| `GET /control/downloads` | `downloads` 179-181 | — | `DownloadProgress[]` |
| `GET /control/health` | `health` 183-188 | — | `{ok:true, detail:"hearthd 0.1.0"}` — constant; ignores engine state |
| `GET /control/endpoint` | `endpoint_info` 190-192 | — | `{endpointId}` |
| `POST /control/load` | `load` 199-207 | `{id}` | 204, or 409 `{error}` |
| `POST /control/evict` | `evict` 209-214 | `{id}` | 204, or 409 |
| `POST /control/pull` | `pull` 125-173 | `{id}` | 202 (download spawned), 204 (file already present → slot Cold), 404 unknown, 507 `{error:"<id> needs N bytes; M free"}` (`fs4::available_space`) |
| `POST /control/provider/key` | `provider_key` 111-120 | `{keyRef, key}` | 204; writes `keyring::Entry::new("hearthscale", keyRef)`; no read-back route |
| `GET /v1/models` | `v1_models` 216-235 | — | `{object:"list", data:[{id, object:"model", owned_by:"hearthscale"\|<provider>}]}` |
| `POST /v1/chat/completions` | `chat` 240-303 | raw OpenAI JSON; `model` required | 400 no JSON / no model; `cloud:` prefix → `cloud_chat` 552-619; else `ensure_resident` (409 on failure) then byte-for-byte proxy to `http://127.0.0.1:<port>/v1/chat/completions`, status and `content-type` passed through, body streamed; `ReleaseGuard` (623-634) decrements the active count when the stream ends or the client disconnects |
| `POST /v1/images/generations` | `images` 316-355 | `{model?, prompt, size?:"WxH"}` | picks `model` or the first `Engine::Sd` model; default 512×512; takes `image_lock`; `free_vram_for(model)` (409 on failure); `sd::generate` → `{created, data:[{b64_json}]}`; 500 on sd failure |

Error shape everywhere: `{ "error": "<text>" }` (`error()` 636-638).

### 5.2 Local router — loopback only (`server.rs:38-53`); comment: "a granted peer may use models, not administer them"

| Route | Handler (line) | Response |
| --- | --- | --- |
| `GET /local/host` | `host` 357-368 | `{endpointId, backend:"Cuda"\|"Vulkan", vramBytes, engineReady, version, tier, bundleVersion}` |
| `GET /local/appearance` | `local_appearance` 382-413 | `{scheme:"system"\|"light"\|"dark", light: css\|null, dark: css\|null}` — see §11 |
| `GET /local/plugins` | `local_plugins` 417-438 | `[{manifest, enabled, hasRenderer, hasStyles}]` from `shared\plugins\*\manifest.json` and `shared\plugins.json {enabled:[…]}` |
| `GET /local/plugins/{id}/{file}` | `local_plugin_file` 440-459 | only `renderer.js` or `styles.css`; id must be `[A-Za-z0-9-]` |
| `GET /local/grants` | `local_grants` 461-463 | `string[]` of endpoint ids |
| `POST /local/revoke` | `local_revoke` 470-475 | `{id}` → 204 (rewrites `grants.json` only) |
| `GET /local/peers` | `local_peers` 477-486 | `[{id, connectedAt: unixSeconds}]` |
| `POST /local/quit` | `local_quit` 488-491 | 204; fires `state.quit` |
| `GET /local/account` | `local_account` 493-500 | `{linked: bool, linking: url\|null}` |
| `POST /local/link` | `local_link` 505-534 | `{url}`; 409 "already linked"; 502 if no URL within 15 s |
| `POST /local/unlink` | `local_unlink` 536-539 | 204 |
| `GET /local/directory` | `local_directory` 541-546 | api JSON passthrough; 409 on error |

---

## 6. Models: catalog, download, load, unload, serve

**Catalog** — `hearthd/src/manifest.rs`. `Manifest { tier, version, models: ManifestModel[] }` (11-15) is embedded at compile time: `load()` = `serde_json::from_str(include_str!("../manifest.json"))` (43-45). `ManifestModel { id, name, role, engine, tool_call_format, context_length, file, url, sha256, size_bytes, vram_bytes }` (24-41); `vram_bytes` is "Estimated total VRAM at load … the residency planner budgets with this, it is not measured" (38-40). `enum Engine { Llama, Sd }` (17-22) — the only two engines that exist.

`hearthd/manifest.json` — tier `"dev"`, version `"0.0.1"`, three models:

| id | name | role | engine | ctx | file | size | vram est. |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `qwen3-4b` | Qwen3 4B | chat | llama | 16384 | `Qwen3-4B-Q4_K_M.gguf` | 2.50 GB | 6.5 GB |
| `qwen3-0.6b` | Qwen3 0.6B | utility | llama | 8192 | `Qwen3-0.6B-Q8_0.gguf` | 0.64 GB | 2.0 GB |
| `sd15` | Stable Diffusion 1.5 | image | sd | 0 | `v1-5-pruned-emaonly.safetensors` | 4.27 GB | 4.0 GB |

All URLs are `huggingface.co/<repo>/resolve/main/<file>` with pinned sha256. Total first-run download: about 7.4 GB of models plus the engine zips.

**Plugin extensions** — `plugin_extensions(plugins_dir)` (104-163): for each folder in `shared\plugins` whose name is in `shared\plugins.json {enabled:[…]}` (`enabled_plugins`, 89-98), parse `manifest.json` as `PluginManifestFile { id, models: PluginModelEntry[], providers: ProviderDecl[] }` (61-85). Models become `ManifestModel` with `id: "plugin:<pluginId>/<modelId>"` (147), `role: "plugin"`, file `plugin-<pluginId>-<modelId>.<ext>`; `engine` strings accepted: `"llama" | "llama-server" | "sd" | "stable-diffusion"` (131-138). `ProviderDecl { id, base_url, key_ref, models[] }` (50-57). `AppState::rescan_plugins()` (`state.rs:112-121`) re-reads on `GET /control/bundle` and `POST /control/pull`.

**Download** — `hearthd/src/download.rs` `fetch(client, url, dest, sha256, progress)` (13-65): if `dest` exists and hashes correctly return; otherwise delete it; write to `<dest>.part`, resume with `Range: bytes=<offset>-` (30-37; falls back to offset 0 if the server does not answer 206), stream chunks, hash the `.part`, on mismatch delete and `bail!("checksum mismatch …")` (58-62), then rename into place. No auth header, no retry, no pause/cancel, no bandwidth limit, no parallelism control.

**Residency** — `hearthd/src/state.rs`. `enum Slot { Cold, Downloading, Loading, Resident { proc: EngineProcess, last_used: Instant, active: u32 } }` (19-28). `AppState` (40-65) holds `manifest`, `plugin_models: RwLock<Vec<ManifestModel>>`, `providers: RwLock<Vec<ProviderDecl>>`, `probe`, `http: reqwest::Client`, `slots: tokio::Mutex<HashMap<String, Slot>>`, `downloads: Mutex<HashMap<String,(u64,u64)>>`, `endpoint_id`, `peers`, `engine_ready: AtomicBool`, `image_lock: Mutex<()>`, `quit: Notify`, `key: iroh::SecretKey`, `linking: Mutex<Option<String>>`.

- `ensure_resident(id) -> Result<u16 port>` (153-211): unknown id → error; non-Llama engine → `"model {id} does not serve chat"` (157-159); `Resident` → bump `last_used`, `active += 1`, return port; `Downloading` → error "still downloading"; `Loading` → sleep 200 ms and retry (175, 209); `Cold` → error if file missing, else `evict_to_fit`, set `Loading`, drop the lock, `EngineProcess::spawn`, set `Resident { active: 0 }` and loop.
- `evict_to_fit` (215-250): `budget = probe.vram_bytes - VRAM_RESERVE` (1 GiB, line 17); sums `vram_bytes` of `Resident` slots only; while it does not fit, evicts the least-recently-used slot with `active == 0` by overwriting it with `Slot::Cold` (dropping `EngineProcess` kills the child); if none is idle → `"no VRAM for {}: all resident models are busy"`.
- `free_vram_for(model)` (254-257) for the transient image process; `release(id)` (260-265); `evict(id)` (267-277) — sets Cold regardless of `active`; `shutdown()` (279-284) sets every slot Cold.

There is no idle timeout, no OS memory-pressure signal, no system-RAM budget, no measured VRAM, no push notification of state changes (surfaces poll).

**Serving** — one `llama-server` child per resident model on an ephemeral loopback port; hearthd proxies `/v1/chat/completions` without altering the body. Image generation is a transient `sd*.exe` process per request.

---

## 7. Runtimes and binaries; GPU/CPU selection

**llama.cpp** — `hearthd/src/engine.rs`. `LLAMA_TAG = "b10453"` (16). Assets are pinned GitHub release zips with sha256: CUDA 12.4 win-x64 (`llama-b10453-bin-win-cuda-12.4-x64.zip` + `cudart-llama-bin-win-cuda-12.4-x64.zip`, 23-32) and Vulkan win-x64 (34-37). `ensure_installed(client, backend)` (53-77) downloads and `unzip_flat`s (81-96) into `engines\llama-b10453-<backend>\`; requires `llama-server.exe` (47-48). `EngineProcess::spawn(probe, model, client)` (105-148) runs:

```
llama-server.exe -m <models>\<file> -a <id> --host 127.0.0.1 --port <free> -c <contextLength> -ngl 999 --jinja
```

with stdout and stderr to `Stdio::null()` (128-129), then polls `GET /health` every 200 ms up to 600 times (120 s) (135-148). `Drop` kills the child (156-160). `free_port()` binds port 0 and releases it (164-166).

**stable-diffusion.cpp** — `hearthd/src/sd.rs`. `SD_TAG = "master-820-de298c2"` (14); CUDA 12 win-x64 zips only (21-30). `ensure_installed` skips with a warning when the backend is not CUDA (49-52: "image generation is CUDA-only for now; skipping sd engine"). `sd_exe()` takes any `sd*.exe` in the engine dir (38-46). `generate(model, prompt, w, h)` (73-114) runs `sd -m <weights> -p <prompt> -o %TEMP%\hearthscale-<pid>.png -W <w> -H <h> --steps 20 --type f16` in `spawn_blocking`, reads the PNG, deletes it.

**No other runtime exists.** No embeddings, no audio (STT/TTS), no video, no vision input path, no MLX, no vLLM, no Ollama/LM Studio detection.

**Probe** — `hearthd/src/probe.rs`: `enum Backend { Cuda, Vulkan }` (6-9); `Probe { backend, vram_bytes }` (11-15). `probe()` (20-42) runs `nvidia-smi --query-gpu=memory.total --format=csv,noheader,nounits`; success → `Cuda` with the first GPU's MiB; anything else → `Vulkan` with an **assumed 8 GiB** (38-41; comment: "VRAM for Vulkan is assumed, not probed — replace when a non-NVIDIA machine matters"). There is no CPU-only backend, no multi-GPU handling, no Metal, no ROCm.

**Shipping**: engines are not in any installer; they are downloaded from GitHub on first run. `tauri.conf.json` has `bundle.active: false`. Nothing is signed. The only build instruction is `CARGO_TARGET_DIR="$LOCALAPPDATA/hearthscale-target" cargo check --workspace` (README, AGENTS.md).

---

## 8. Per-model settings

None exist. Everything a model gets comes from the manifest row (`context_length`, `file`, `vram_bytes`) plus fixed flags in `engine.rs:113-127` and `sd.rs:88-103`. There is no settings file, no `/control/settings` route, no per-model temperature/top-p/repeat-penalty defaults, no KV-cache type, no `--parallel`/slots, no thread count, no partial offload (`-ngl 999` always), no chat-template override, no reasoning-format flag, no sampler presets, no negative prompt, seed, steps or sampler for images. Requesters send OpenAI parameters in the body and llama-server applies them per request.

---

## 9. How the desktop and hearthp talk to hearthd

**Platform side** — `packages/platform/src/inference.ts`:
- `class LoopbackProvider implements InferenceProvider, ImageProvider` (30-138), `baseUrl` defaults to `http://127.0.0.1:7283`. `hello()` (36-46) POSTs `/hello` and throws on `outdated`. `generateImage(request, signal)` (50-66) POSTs `/v1/images/generations` and maps `b64_json → b64Json`. `complete(request, signal)` (76-137) POSTs `/v1/chat/completions` with `stream: true` (`toWire`, 246-258), parses SSE (`sseJson`, 224-244), accumulates `tool_calls` fragments and emits them complete on the final chunk, and enforces `IDLE_DEADLINE_MS = 60_000` (28) — no chunk for 60 s aborts with "the inference machine stopped responding".
- `class InferencePlane` (152-201): `providerId = 'hearthd:loopback'` (156); `ensure()` (169-194) runs `hello()`, fetches `GET /control/bundle`, picks the first `role === 'chat'` as `model`, the first `role === 'utility'` (or the chat model) as `summaryModel`, and `contextTokens = Number(process.env.HEARTHSCALE_CTX) || chat.contextLength` (184); caches forever after the first success; `status()` is `'ok'` iff the cache is filled; `probe()` swallows errors at boot.
- `packages/platform/src/boot.ts:159-194`: reads `<data>/inference.json` `{ remote: { endpointId, relayUrl?, directAddresses?, alpn? } }`; if present, an `IrohDialer` listens on a loopback proxy and `LoopbackProvider(engineBaseUrl)` points at it. Nothing writes this file.
- `packages/platform/src/server.ts:280-318`: the relay. `GET /inference/:what` maps `health → /control/health`, `models → /control/bundle`, `usage → /control/usage` (301-305); `GET /v1/models` and `POST /v1/chat/completions` relay the body as text; any fetch failure → 503 `{error:"inference-unreachable"}`. `GET /hello` (245-262) reports `inference: options.inference.status()`. The titler (`maybeTitle`, 1560-1600) and compaction use `models.summaryModel`. `apps.ts:742-745` reads `contextTokens` for prompt composition (falls back to 16 384 when unreachable); `apps.ts:1012-1016` installs `create_image` (`packages/agent/src/tools/image.ts:10-35`, `mutating: false, outbound: false`, saves the PNG into the session's `files/`) when an app `uses: 'tools.image'` (`bundled/chat/app.json:21` does).
- `packages/agent/src/types.ts:18-28`: `InferenceProvider.complete` and `ImageProvider.generateImage` — the only seams.

**Desktop side** — `apps/desktop/src/renderer/src/shell/Shell.tsx`: the renderer fetches `http://127.0.0.1:7283/control/bundle` directly at boot (322-327; comment "The inference client's absence surfaces on the first turn"). `localModels` = `role === 'chat' && !location`; `cloudModels` = `location === 'cloud'` (517-524). `modelId = mem.model ?? session?.model ?? defaultModel?.id` (526); `contextTokens = … ?? 16384` (531). The model chip (1003-1049) shows a laptop or cloud glyph, the model `name` in mono uppercase, a chevron, and a tip "Runs locally / on this computer" or "Runs in the cloud / via <provider>". The menu (1351-1389) has sections "ON THIS DEVICE" and "CLOUD PROVIDERS" and writes `patchMem({ model })`. `settings/pages/Providers.tsx` (1-29) is read-only: "This device — N models installed / Not reachable" and one "Connected" row per cloud provider id parsed from `cloud:<p>/…`.

The desktop main process (`apps/desktop/src/main/`) contains no reference to hearthd or port 7283: the desktop neither probes nor spawns hearthd. `apps/hearthp/src/cli.ts:250` `doctor` prints `inference <ok|unreachable>` from `/hello`.

---

## 10. iroh remote serving, grants and consent

`hearthd/src/iroh_srv.rs`: `secret_key()` / `client_secret_key()` (19-35) load or generate 32-byte keys at `device.key` / `client.key`. `bind(key)` (40-48): `Endpoint::builder(presets::N0)` with `MdnsAddressLookup` (LAN discovery without internet) and ALPN `hearthscale/contract/0`. `serve` (58-75) accepts connections; `serve_connection` (77-107) checks `grants::is_granted(remote)` once at connect, otherwise `ask_consent` (112-137): sends `ConsentRequest { peer, reply: oneshot<bool> }` on the channel, waits up to 120 s, and on approval writes a standing grant with `grants::add`. Without a consent channel (CLI binary) an ungranted peer is refused. Each accepted bi-stream is one HTTP/1.1 connection served by the same axum `Router` (`TowerToHyperService`, 96-103). Peers are recorded in `state.peers` by endpoint id (94, 105).

`hearthd/src/grants.rs`: `grants.json` is a JSON array of endpoint-id strings; `list` (12), `add` (19; validates `EndpointId::from_str`), `remove` (29), `is_granted` (35). Header comment: "Managed by CLI for now; the shell UI takes over later."

`hearthd/src/client.rs`: the CLI's own dialer — `iroh_request` (20-58) opens one bi-stream per request and uses hyper's http1 client with `host: hearthd`; `loopback_request` (60-77); `hello` (103-108); `chat` (111-158) prints streamed `choices[0].delta.content`.

The platform's mirror: `packages/platform/src/iroh.ts:200-215` (`IrohDialerOptions.alpn` "A remote `hearthd` engine speaks its own") and `packages/platform/host/iroh-endpoint.cjs:38-47`.

**Account linking** — `hearthd/src/link.rs`: `api_base()` = `HEARTHSCALE_API` or `https://app.hearthscale.com` (13-15). `link()` (53-119): PKCE-style verifier/challenge, `POST {base}/api/link/start {endpointId, name, codeChallenge}` → `{linkId, nonce}`; opens `{base}/api/link/{linkId}` in the browser; signs `hearthscale-link:{linkId}:{nonce}` with the device key; polls `POST /api/link/complete {linkId, codeVerifier, signature}` every 2 s up to 300 times; stores `StoredToken { token, apiBase }` in `device-token.json`. `directory()` (123-137) GETs `/api/directory/devices` with the bearer token and forgets the token on 401. `unlink()` (139-148) DELETEs `/api/directory/device`. `hostname()` reads `COMPUTERNAME` (150-154).

---

## 11. The local appearance route

`server.rs:382-413` `local_appearance`: reads `shared\appearance.json` then `inference\appearance.json`, each overriding per field: `scheme` (only `system|light|dark` accepted), `light` and `dark` (colourway folder names). For each named folder under `shared\themes\<folder>\`, it requires `manifest.json` with a `name` and returns the text of `light.css` or `dark.css` respectively. Response `{ scheme, light: css|null, dark: css|null }`. `shell/ui/src/main.tsx:19-25` fetches it before the first render and passes `theme={scheme}` and `palettes={{light, dark}}` to `ThemeRoot`; an unreachable daemon yields the defaults. This mirrors `apps/desktop/src/shared/appearance.ts:40-43` `readAppearance(sharedDir, dataDir)` and satisfies DESKTOP.md Slice 6 "hearthd resolves the same two folders".

---

## 12. What the shell UI shows today

`shell/ui/src/App.tsx` polls seven routes every 2 s (`refresh`, 91-119): `/local/host`, `/control/models`, `/control/bundle`, `/control/downloads`, `/local/grants`, `/local/peers`, `/local/account`. States: `stopped` ("The inference server was stopped."), `!host` ("Connecting…" / "Waiting for the local daemon…"), `setupRunning = !host.engineReady || downloads.length > 0` (143) → `Onboarding` (179-230: "Setting up your local AI", "Preparing engines…", one gold progress bar per download, "N/M models ready", "verifying files…"), else `Dashboard` (261-494):

- **Models on this device** — one row per `ModelStatus`: state dot, name, role label; "Stop" (→ `POST /control/evict`) when resident; "Start" (→ `POST /control/load`) when cold and not image role; image role reads "on demand".
- **Connected devices** — `peers` with shortened key and "since <time>".
- **Access grants** — shortened endpoint ids with "Revoke" (→ `POST /local/revoke`).
- **Account** (`AccountSection`, 496-555) — "Sign in & link" (→ `POST /local/link`), "Waiting for approval in your browser…", or "Linked to your account" with "Unlink" and the directory's other devices.
- **This device** — endpoint id with Copy, a help modal (449-491) that states "Any OpenAI-compatible tool works at `http://127.0.0.1:7283/v1` — chat, images, model list. No key, no account, no internet", and "Quit Hearthscale" (→ `POST /local/quit`).
- `PluginPanels` (`plugins.tsx:108-121`) — panels registered by enabled plugins with surface `"inference"`, whose `renderer.js` is fetched from `/local/plugins/<id>/renderer.js` and executed with `new Function('require','module','exports', code)` (97) against a host `require` for `hearthscale`, `@hearthscale/ui`, `react`, `react/jsx-runtime`, `react-dom`; the `ShellPluginApi` hands out `controlUrl: 'http://127.0.0.1:7283'` (18-24).

There is no model download UI (no button calls `/control/pull`), no model delete, no settings, no log view, no bundle/tier picker, no way to enter a provider key, no pairing/QR flow (grants are created only by answering the native consent dialog).

---

## 13. What is verified on real hardware

`apps/inference/README.md:35-41`: "Streamed chat and image generation on loopback with multi-model residency; a laptop with only `hearthd.exe` dialing the desktop's GPU over iroh, approved through the shell's consent dialog, on one Wi-Fi and across networks; grant revocation closing the connection; the linking flow against a local api and Postgres. Not yet verified: offline LAN with mDNS only; the macOS build." `C:\Users\Bebob\hs-verify\slice6\DEFERRED.md` adds: the platform's remote-engine dialing (`inference.json`) and the 60 s idle deadline are built but unverified; the desktop pair-by-ticket UI, platform picker, composer provider display and the top-row dashboard icon are not built.

---

## Findings

### A. Multiple model kinds (text, image, video, audio)

1. **Only two engines exist**: `Engine::Llama` and `Engine::Sd` (`manifest.rs:17-22`). `role` is a free string; the only roles in use are `chat`, `utility`, `image`, `plugin`, `cloud`. No audio (STT/TTS), video, embeddings or vision-input path exists anywhere in hearthd, the contract or the platform. `generation.ts:1-12` advertises `/v1/embeddings` and `/v1/audio/*`; neither is routed (`server.rs:18-34`).
2. **Image generation is Windows + CUDA only** (`sd.rs:49-52`); on Vulkan machines the 4.27 GB SD 1.5 file is still downloaded at every first run (`daemon.rs:92-121` downloads every manifest model unconditionally) and can never be used.
3. **Image parameters are fixed**: `--steps 20 --type f16`, 512×512 default, one image per call; `n`, `seed`, negative prompt, `response_format`, `quality` are ignored (`server.rs:305-355`, `sd.rs:88-103`). The temp file name `%TEMP%\hearthscale-<pid>.png` is shared by all requests of one process (serialized by `image_lock`, so safe, but a crash leaves it behind).
4. **`/control/load` on an image model answers 409** ("does not serve chat", `state.rs:157-159`); the UI hides Start for image role to compensate (`App.tsx:332`).
5. **The whole daemon is Windows-only**: `.exe` names (`engine.rs:48`, `sd.rs:41`), `%LOCALAPPDATA%` `expect` (`paths.rs:8,20`), `nvidia-smi`, `COMPUTERNAME`, win-x64-only asset tables (`engine.rs:23-37`, `sd.rs:21-30`). No macOS/Metal or Linux build path exists, contrary to the README's "Not yet verified: the macOS build" (it cannot run).

### B. Dynamic load/unload under memory pressure

6. **VRAM is assumed on non-NVIDIA GPUs** (8 GiB, `probe.rs:38-41`) and estimated per model by hand in the manifest (`vram_bytes`, "not measured"). There is no CPU-only mode and no partial offload: `-ngl 999` always (`engine.rs:122-123`); a model larger than VRAM fails at spawn with stdout/stderr discarded (`engine.rs:128-129`), so the user sees only "llama-server exited during startup".
7. **Two concurrent cold loads can overcommit VRAM**: `evict_to_fit` sums only `Resident` slots (`state.rs:223-227`); a slot in `Loading` holds no VRAM in the arithmetic, so a second `ensure_resident` for a different model while the first is `Loading` passes the budget check.
8. **`POST /control/evict` kills a model mid-generation**: `evict()` (`state.rs:267-277`) ignores `active`; the dashboard's "Stop" button therefore aborts any in-flight stream, including a remote peer's.
9. **No idle unload, no OS pressure signal, no push events**: a resident model stays until another load needs its VRAM. `model/residency` (PLATFORM §6.4 line 816, §10) has **no emitter** anywhere (repo-wide grep is empty); hearthd has no SSE/websocket; the shell polls at 2 s, the tray at 3 s.
10. **Orphaned engines on a hard kill**: children are killed only via `Drop` on a clean shutdown (`engine.rs:156-160`, `state.rs:279-284`); no Job Object or pid sweep, so a crashed hearthd leaves `llama-server.exe` holding VRAM and a port. PLATFORM §3.3 requires "A child's pid is recorded and swept at the next start".
11. **120 s load ceiling**: 600 × 200 ms health polls (`engine.rs:135-148`); a large model on a slow disk fails to load and is killed.
12. **Startup download failure wedges the UI**: `start_downloads` leaves the slot `Downloading` and the `downloads` entry in place on error (`daemon.rs:118`, entry removed only on success at 115), so `setupRunning` stays true forever with a frozen bar, and `ensure_resident` answers "still downloading" until restart. `pull` (`server.rs:163-170`) does it right (resets to Cold, clears progress) — two behaviours for one situation.
13. **Free-VRAM race for images**: `free_vram_for` releases the `slots` lock before `sd::generate` runs (`server.rs:337-340`); a chat request arriving in between reloads a model and overcommits.
14. `ModelStatus.progress` is declared in TS (`control.ts:55-56`, "the desktop UI's loading animation reads this") but is absent in Rust and read nowhere — dead contract surface.

### C. Model settings

15. **No per-model or global settings exist** (see §8). PLATFORM §1 says users never pick "models, quantizations or context sizes", but the plan will still need engine defaults per tier; nothing holds them today except the compiled manifest.
16. **The context length used for budgets is the catalog's claim**, not the engine's effective value (`inference.ts:184`), contrary to §10. `HEARTHSCALE_CTX` (a manual-test knob) sits in the production path (`inference.ts:179-184`).
17. **The §10 session key for prompt caching is not implemented**: `toWire` (`inference.ts:246-258`) sends none; hearthd passes bodies through; llama-server runs with default slot handling and no `--slot-save-path` or cache flags.
18. **The tier bundle is compiled in** (`manifest.rs:43-45`, `include_str!`); no remote bundle fetch, no tier selection, no "model-bundle choice" in onboarding (§3.5). The header comment says real bundles "become centrally updated downloads later" — an unbuilt seam.
19. **Every manifest model auto-downloads at first start without consent, disk check, pause, cancel or delete** (`daemon.rs:70-121`); only `pull` checks free space (`server.rs:135-147`). There is no "delete model" route or UI.
20. `InferencePlane.ensure()` caches the bundle forever and `status()` stays `'ok'` after one success (`inference.ts:163-171`): a hearthd that dies, restarts with a different bundle, or gains a plugin model is invisible to `hearthp` until `hearthp` restarts. `ResolvedModels.model` comment "there is no model menu" (`inference.ts:141`) is stale — the desktop chip menu exists (`Shell.tsx:1351-1389`).

### D. Model discovery from Hugging Face

21. **No discovery exists.** URLs are hand-pinned `resolve/main` links with pre-computed sha256 (`manifest.json`; plugin entries require `url`, `sha256`, `bytes`, `vramBytes`, `contextLength`). No HF Hub API search, repo listing, GGUF metadata read (architecture, context, chat template), no `HF_TOKEN`/gated-model support (`download.rs:30-34` sends an unauthenticated GET, so Llama/Gemma-class gated repos cannot be fetched), no quantization choice, no multi-file (sharded) GGUF support.
22. **"Bring-your-own-model is tolerated"** (§10) but a dropped-in file is invisible: the slot map is built from the manifest and plugin lists only (`state.rs:73-78`, `statuses` 123-135); a file without a manifest row cannot be loaded.

### E. Ollama / LM Studio interop

23. **Nothing exists.** SOMEDAY.md names "detecting and tunneling existing runtimes (Ollama, LM Studio)" with no trigger. hearthd has no probe for `:11434` or `:1234`, no blob import from `~/.ollama/models`, no proxy path for a local OpenAI-compatible server.
24. The only upstream-proxy shape is `ProviderDecl` (`manifest.rs:50-57`, `cloud_chat` `server.rs:552-619`), which (a) namespaces ids `cloud:<p>/<m>` and stamps `location: "cloud"` (`server.rs:86-96`), so a local Ollama tunnelled through it would be shown as cloud, and (b) refuses without a keychain key (`server.rs:577-586`), so a keyless local runtime needs a dummy key. Not a usable interop path.

### F. Security and threat model

25. **Permissive CORS on the management plane**: `CorsLayer::permissive()` is applied to the merged contract + local router (`daemon.rs:31-34`, comment "management stays local by binding, not by origin checks"). Binding to 127.0.0.1 does not stop a web page in the user's browser from calling `POST /local/quit`, `POST /local/revoke`, `POST /control/evict`, `POST /control/provider/key` (overwrite a provider key), `POST /local/link`, or reading `/local/grants`, `/local/peers`, `/local/account`, `/local/plugins/*`. There is no token, no origin allowlist, no CSRF defence. `hearthp` solves the same problem with a keychain token; hearthd has none.
26. **Granted iroh peers get administration routes**: the shared router (`server.rs:18-34`) includes `/control/load`, `/control/evict`, `/control/pull` (start a multi-GB download on the host), and `/control/provider/key` (write into the host's keychain), contradicting the local-router comment "a granted peer may use models, not administer them" (`server.rs:36-37`) and the spirit of §2 rule 1.
27. **Revoke does not close a live connection** in the current code: grants are checked once at connect (`iroh_srv.rs:84`); `local_revoke` only rewrites `grants.json`. The README claims revocation closed the connection when verified; re-verify against this code.
28. Grants are bare endpoint ids with no name, date or last-use; `grants.json`, `device.key`, `client.key` and `device-token.json` are plain files in the data dir (no keychain). `peers` is keyed by endpoint id, so two connections from one peer collide (`iroh_srv.rs:94,105`).
29. The consent channel has capacity 4 and the dialog blocks a thread (`shell/src/main.rs:30,110-121`); the knock times out after 120 s (`iroh_srv.rs:125`).

### G. Canon-versus-code gaps (declared, not built)

30. **Supervision**: neither the desktop main process nor the Tauri shell probes/attaches/spawns a separate hearthd; the shell embeds the daemon in-process and the desktop has no hearthd code at all. §3.3's attach-or-spawn, the pid sweep, the drain on shutdown, the sleep inhibitor, the "Quit Hearthscale (inference)" tray label, and the update path are unbuilt. Single-instance detection is only the bind error (`daemon.rs:36-43`).
31. **Logging**: stdout only (`main.rs:45-50`, `shell/src/main.rs:21-26`); with `windows_subsystem = "windows"` the shipped shell logs nowhere. §3.4 requires "one rotating local log under the data root".
32. **The renderer still fetches the bundle from 7283 directly** (`Shell.tsx:322-327`); §10/§12 say this "goes". With a remote engine configured in `inference.json`, the chip would show the local machine's bundle (or none) while turns run remotely.
33. **App-declared models and providers are not bridged**: `AppModel`/`AppProvider` are parsed by the platform from `app.json`, but nothing writes `shared\plugins\<id>\manifest.json` or `shared\plugins.json` (repo-wide grep empty), and nothing calls `/control/provider/key`. hearthd namespaces them `plugin:<id>/…` (`manifest.rs:147`) where §10 says `app:<id>/<model>`. The hearthd plugin folder scan, the shell's `new Function` plugin runtime (`plugins.tsx:97`, the in-process `require` design §17 reversed) and the `controlUrl` hand-out (§12 says it goes) are unreachable or superseded code under rule 2/3.
34. `GET /inference/usage` on `hearthp` relays to `/control/usage` (`server.ts:304`), which hearthd does not serve → 404 passes through. `/control/health` is a constant `ok:true` and never reflects `engine_ready` or a failed engine install.
35. `link.rs` defaults to `https://app.hearthscale.com` (`link.rs:14`) — the deleted web-app host (AGENTS.md "What is currently red"). §11 moves linking into `hearthp` and the token into the keychain; `device-token.json` and the shell's Account card remain, built against an api "that has never run against this rebuild".
36. Engine install failure is logged and swallowed (`daemon.rs:88`); the UI then shows "Preparing engines…" indefinitely (`App.tsx:143,208-213`). First run requires internet for the engine zips (GitHub) and models (Hugging Face); nothing is shipped in the installer, and `bundle.active: false` produces no installer at all.

### H. Comment hygiene (rule 1 violations to clean when touched)

37. `sd.rs:3` "waits for a real need", `sd.rs:50` "CUDA-only for now"; `grants.rs:2-3` "Managed by CLI for now; the shell UI takes over later" (also factually stale — the UI revokes); `manifest.rs:1-3` "become centrally updated downloads later … placeholder dev bundle"; `probe.rs:18-19` "replace when a non-NVIDIA machine matters"; `shell/src/main.rs:3` "No windows yet; onboarding comes later" (stale — a window exists); `contract/src/control.ts:26-28` and `generation.ts:10-11` "Stubs: shapes fill in as … grow their first vertical slice".

---

## Questions the plan must answer

1. **Which model kinds ship at launch, and on which engines?** Text only (llama.cpp) is the only complete path. Image (sd.cpp, CUDA-only) exists; audio, video, embeddings and vision input do not. Does launch keep SD 1.5, replace it, or drop image generation until a cross-backend engine exists? Does voice (v0.5 per §10) stay out?
2. **Which platforms and GPU vendors are in scope?** Today: Windows x64 with NVIDIA (CUDA) or "other" (Vulkan, VRAM guessed). Is a CPU-only/partial-offload mode required for low-VRAM machines? Do macOS (Metal) and Linux ship at launch or after?
3. **Tier bundles and reference machines (§14 open)**: what are the tiers, their models, quantizations and context sizes; where is the bundle hosted and how is it updated; does onboarding offer a choice (§3.5 says it does) and what happens on a machine below the lowest tier?
4. **Download consent and disk**: may hearthd download ~7 GB on first start without a per-model prompt? Is a disk-space check, pause/cancel, delete and a chosen models folder required? Does the installer ship the engine binaries offline?
5. **Memory policy**: is LRU-at-load enough, or does launch need idle unload, measured VRAM, a system-RAM budget, and a defined answer to "evict while busy"? Should `model/residency` become a real push event and, if so, over which channel (hearthd has none)?
6. **Per-model settings**: are engine defaults (sampler, KV cache type, parallel slots, prompt-cache/session-key pinning) fixed per tier by us, or exposed to the user at all? §1 says users never pick; §10 requires the session key and the engine's effective context — who builds these and when?
7. **Hugging Face and BYO models**: does launch support any model outside the curated bundle (HF search, gated-repo tokens, GGUF metadata reading, dropped-in files), or is "tolerated, not supported" the launch stance?
8. **Ollama / LM Studio**: stay in SOMEDAY, or become a launch detection/tunnel path? If the latter, how are such models labelled (they are neither curated-local nor `cloud`)?
9. **Management-plane security**: what authenticates the loopback management routes (token like `hearthp`, origin allowlist, or moving management into the Tauri IPC)? Which control routes may a granted iroh peer call at all?
10. **Supervision and lifecycle ownership**: who spawns and updates hearthd in each download (server app, desktop client, service on headless), what does the tray Quit label say, and is the drain/pid-sweep/rotating-log work part of launch?
11. **App-declared models and providers**: build the bridge (`hearthp` → hearthd, `app:` namespace, key delivery over `/control/provider/key`) for launch, or delete the hearthd plugin scan, the shell plugin runtime and `AppModel`/`AppProvider` until an app needs them?
12. **Accounts**: does the inference dashboard keep its Account card and `link.rs` (pointing at a deleted host) for launch, or does linking move into `hearthp` first per §11?
13. **The server app's UI stack** (§14: "Tauri today") and the user-visible names of the two downloads ("the server app" is a placeholder).
