# Hearthscale inference client

The inference plane as its own program, in Rust. It is a separate project from
the platform daemon and the desktop client (`docs/archive/PLATFORM.md` §1) and is
shelved while the platform is rebuilt; only its contract matters to the
platform. It ships in the **server app** download together with its own
dashboard UI, and in the default download beside the desktop app.

- **`hearthd`** — the daemon: model catalog, checksummed resumable downloads,
  the engine set (`engine-set.json`: one pinned build of llama.cpp and
  stable-diffusion.cpp per platform, surveyed for compatibility, one selected
  per engine kind, recorded in `<data>/engines/engines.json`), the model
  library (`<data>/models/<publisher>/<model>/model.json`, the release's
  `catalog.json` in the bundle root), one `llama-server` in router mode driven
  through `hearthscale.ini` with autoload off, the residency plan (LRU at
  `maxLoaded`, keep-alive sweeper, unload refused while a request streams),
  `stable-diffusion.cpp` per image request, the inference contract in two
  planes — the contract plane (`/hello`, `/control/models`, `/control/events`,
  `/control/health`, `/v1/*`) on loopback and to granted iroh peers, the local
  plane (`/local/*`: engines, loads, pulls, settings, grants, knocks) on
  loopback only — one bearer token per install on every loopback request
  (keychain `hearthscale` / `inference-token`; a file under the data root on
  Linux), a CORS allowlist of the dashboard's origin, pending knocks in
  `knocks.json` answered by the dashboard's dialog or `hearthd grant`, and
  account linking against the device directory.
- **`shell`** — the Tauri shell: tray, the knock dialog, a dashboard that
  reads the catalogue and follows the daemon's event streams (models, the
  Runtime section with the engine set, grants, the account card), and the
  one Tauri command that hands the dashboard the install's token.

It serves requesters exclusively through `packages/contract`. Same-machine
discovery uses the well-known loopback port, never the directory service, and
no online sign-in gates local use. It never executes tools: a model emitting
tool-call syntax is output format, not authority.

## Build

This is its own Cargo workspace. Always redirect the target directory — the
repo lives in Dropbox, whose file locks break builds in place:

```
CARGO_TARGET_DIR="$LOCALAPPDATA/hearthscale-target" cargo check --workspace
```

`shell/ui` is the one pnpm member inside this folder.

The desktop launches the Server with `--no-tray` and a piped stdin. EOF or a
read error shuts down its engines and daemon, including when the desktop
crashes. Running the Server independently keeps its tray and lifetime; a
manual `--no-tray` launch requires an owner that holds stdin open.

The engines the release ships live beside the executable, in
`<exe dir>/engines/<engine folder>/`; the installer places that tree inside the
app bundle, at `resources\inference`, and a source checkout stages it into the
target directory once:

```
CARGO_TARGET_DIR="$LOCALAPPDATA/hearthscale-target" node scripts/stage.mjs [--release]
```

Optional packs (CUDA on Windows, ROCm on Linux) are not staged; the Runtime
section of the dashboard installs them into the data root on request.

## Verified on real hardware

Streamed chat and image generation on loopback with multi-model residency; a
laptop with only `hearthd.exe` dialing the desktop's GPU over iroh, approved
through the shell's consent dialog, on one Wi-Fi and across networks; grant
revocation closing the connection; the linking flow against a local api and
Postgres. Not yet verified: offline LAN with mDNS only; the macOS build.

Explore reads sorted GGUF listings, download candidates and sanitised model cards
from Hugging Face. Direct repository links show metadata only when it was read
from the listing. Download and token-save failures are shown in the page.
