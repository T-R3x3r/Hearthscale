# Apps and interface

Status: exploratory design, October 2026. Nothing here is implemented unless "What exists today" says so.

## Goal

Apps stay real apps. People drive them mostly by prompt and voice, with manual controls, above all for creative work. Every new part of the vision shows the same way in every app, because it comes from the UI kit.

## End state

- The composer takes voice. Apps give canvases, selections and sliders next to the prompt.
- The hearth is an app. Other apps read granted memory and use the built-in messaging tools.
- Memory, channels, swarms, credits and status all have shared interface parts in `packages/ui`.
- The phone shows the hearth, approval cards and the capture inbox.

## What exists today

- **The app model.** Every package is an app, and an app with no surface is headless. Apps own their UI. The Platform gives a frame, the MCP Apps bridge and the UI kit. App code runs in V8 isolates in one fenced worker ([platform README](../../../apps/platform/README.md)).
- **The harness.** The one path of every tool call, with the permission levels Supervised, Auto, Full access and Bypass all permissions.
- **The shell.** It owns the chat, the composer, the approval cards and the live terminal. Views show what they add to a model's context as removable chips ([contexts.rs](../../../apps/platform/views/src/contexts.rs)).
- **The design system.** `packages/ui` with public `hs-*` classes ([CLASSES.md](../../../packages/ui/CLASSES.md)) and the app UI kit `packages/app-ui` ([README](../../../packages/app-ui/README.md)). Icons come from Remix Icon through two role tables ([shell-icons.tsx](../../../packages/ui/src/shell-icons.tsx), [chat-icons.tsx](../../../packages/ui/src/chat-icons.tsx)).
- **Speech.** whisper.cpp and sherpa-onnx run in `hearthd`, but the composer has no voice input.
- **First-party apps.** Ash, Browser, Files, Diff, Terminal, Schedules and Artifacts, in other repositories.

## Design

### Prompt, voice and manual controls

- Voice input in the shell composer, with the existing whisper.cpp runtime.
- Canvas, selection and slider controls in `packages/ui`, so creative apps pair a prompt with direct control. Krea and Figma Make follow this pattern, and people still prefer expert-designed interfaces to generated ones.

### New app interfaces

- **`ctx.memory`.** The manifest declares the memory types and spaces that an app reads and writes, for example "Recipes reads your food preferences and allergies". The person grants this once. Writes carry the app name.
- **Messaging.** Every app agent gets `send`, `inbox` and `channel` tools from the harness ([agent-communication.md](agent-communication.md)).
- **Spend.** A lasting grant "spend up to N credits a day" per app ([economy.md](economy.md)).
- **Dependencies.** The manifest declares the models that an app uses, for the fee stack.

### UI kit parts that the designs need

| Part                                                    | Used by                                   |
| ------------------------------------------------------- | ----------------------------------------- |
| Memory card                                             | The Memory place, answers, proposals      |
| "Noted" chip with Undo and Change                       | Every conversation that writes memory     |
| Answer chips for memories used                          | Every answer that reads memory            |
| Scope badge                                             | Memory cards, channels, attached spaces   |
| Proposal and quarantine review items                    | Shared spaces, facts from outside content |
| The Memory place (search, tabs, filters, weekly digest) | The hearth                                |
| Channel and thread view                                 | The hearth and company channels           |
| Agent card and first-connection approval                | External agents, channel members          |
| Swarm plan card and live board                          | Swarms                                    |
| "Spent today" chip and metering viewer                  | Paid apps and metering                    |
| Tier label for community jobs                           | Community compute                         |
| Earnings monitor                                        | Contributors                              |
| Flame, badges, items and profile card                   | The hearth, profiles                      |
| Recap image                                             | Status                                    |
| Device list and QR join                                 | Own devices                               |

New UI has no subtexts. A label names the action, and a reason goes in a tooltip. Hearth items and season art need a class of illustrated assets beside Remix Icon.

### The phone

The phone app shows the hearth, approval cards, channels and the capture inbox. It uses the same design tokens.

## What to build, by phase

| Phase | Work                                                                                                                                               |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | First-party apps on manifest api 6                                                                                                                 |
| 1     | Voice input, creative controls, the hearth as an app, `ctx.memory`, memory cards and chips, the Memory place, the channel view, a local stats page |
| 2     | The device list and QR join, agent cards, the swarm plan card and live board, the phone app                                                        |
| 3     | Scope badges, the proposal review, the circle channel view, first badges and team pages                                                            |
| 4     | The purchase flow, the "spent today" chip, the metering viewer, company channels                                                                   |
| 5     | Tier labels, the earnings monitor, ranks, flames, items and recap images                                                                           |

## Open decisions

Decisions 13 and 35 in [build-plan.md](../build-plan.md): the art direction for items, and whether the channel view lives in the hearth or in the shell.

## Risks

- Credits, compute markets, swarm settings and profile settings add concepts for people who know nothing about AI. The core stays complete without the markets, and each market stays off by default.
- No study covers voice as the main input for apps.

## Research

- [research/market/apps-and-central-agent.md](../research/market/apps-and-central-agent.md)
- [research/market/personal-memory-products.md](../research/market/personal-memory-products.md)
- [research/market/social-and-gamification.md](../research/market/social-and-gamification.md)
