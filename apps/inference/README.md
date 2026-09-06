# Hearthscale inference client

The inference plane as its own program, in Rust. It is a separate project from
the platform daemon and the desktop client (`docs/archive/PLATFORM.md` §1) and is
shelved while the platform is rebuilt; only its contract matters to the
platform. It ships in the **server app** download together with its own
dashboard UI, and in the default download beside the desktop app.

- **`hearthd`** — the daemon: model catalog, checksummed resumable downloads,
  hardware and backend probe, one `llama-server` child process per resident
  model, LRU eviction against a VRAM budget, `stable-diffusion.cpp` per image
  request, the inference contract over loopback HTTP and over iroh with peer
  grants and a consent knock, plugin-declared models and cloud providers,
  account linking against the device directory.
- **`shell`** — the Tauri shell: tray, consent dialogs, a dashboard with the
  model states, the account card, and a plugin panel runtime. The UI stack of
  the server app is open (`docs/archive/PLATFORM.md` §14).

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

## Verified on real hardware

Streamed chat and image generation on loopback with multi-model residency; a
laptop with only `hearthd.exe` dialing the desktop's GPU over iroh, approved
through the shell's consent dialog, on one Wi-Fi and across networks; grant
revocation closing the connection; the linking flow against a local api and
Postgres. Not yet verified: offline LAN with mDNS only; the macOS build.
