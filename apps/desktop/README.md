# @hearthscale/desktop — the desktop app

The primary product surface: an **Electron** app (decided 2026-08-15,
`docs/mvp/09-repo-structure.md`) hosting the agent harness
(`@hearthscale/harness`), the permission and consent UI, MCP clients,
on-device credentials, and the product UI built from `@hearthscale/ui`.

It talks to an inference client — same machine or a paired device — only
through `@hearthscale/contract`. It never runs models itself.

## Layout

```
src/
  main/                 Electron main process: harness host, windows, IPC
    platform/           everything OS-specific, behind one interface
      platform.ts         the interface every OS module implements
      windows/            Windows implementation
      macos/              macOS implementation
      linux/              Linux implementation
  renderer/             the product UI (React, @hearthscale/ui components)
```

## Rules

- **The renderer is identical on all three OSes.** Anything that differs per
  OS (file access, keychain, tray, autostart, registration of protocol
  handlers) lives only under `src/main/platform/` behind `platform.ts`.
  Nothing outside that directory may branch on `process.platform`.
- **Every UI element starts from `@hearthscale/ui` components** — no
  one-off elements outside the design system (decided 2026-08-15; the
  previous app drifted here and the drift is not repeated).
- The harness runs in the main process; the renderer renders turn state and
  consent cards, and never executes tools itself.

Electron tooling (electron, builder/forge, dev pipeline) is added when the
first window goes up; this scaffold pins the structure and the rules first.
