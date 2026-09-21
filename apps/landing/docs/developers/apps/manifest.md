---
title: The app manifest
description: Declare your app’s identity, capabilities, tools and surfaces.
---

Every app folder contains **app.json**. The manifest tells Hearthscale what to show and what the app asks to do before its code runs.

Use **packages/app-sdk/app.schema.json** in the source checkout as the complete schema. The TypeScript contract lives in **packages/contract/src/app.ts**.

## Identity

| Field       | Purpose                                                              |
| ----------- | -------------------------------------------------------------------- |
| id          | Stable lowercase letters, digits and dashes; matches the app folder. |
| name        | The name shown to people.                                            |
| version     | The extension's semantic version.                                    |
| api         | The platform API major the app targets; these guides use **1**.      |
| description | A short explanation of the app.                                      |
| icon        | The app's icon: see below.                                           |

The icon is **icon.svg**, **icon.png** or a file under **assets/** in the app folder. Give one file and it is shown in both colour schemes. Give one file per scheme and the client and the Marketplace switch between them when the person changes scheme:

```json
"icon": { "light": "assets/icon-light.svg", "dark": "assets/icon-dark.svg" }
```

The **light** file is shown on the light scheme and the **dark** file on the dark scheme, so a dark glyph goes in **light** and a white one in **dark**.

Use optional author, homepage and license fields to identify the publisher and terms for the extension. A Marketplace listing requires an icon, description, licence, one to three **categories** and a **payment** kind. See [packaging](/docs/developers/publish/packaging#app) for the accepted values.

## Fixed entry points

| File       | Role                                                    |
| ---------- | ------------------------------------------------------- |
| app.json   | Required manifest.                                      |
| backend.js | CommonJS backend loaded by the app host.                |
| ui.js      | ES module whose default export activates the interface. |
| ui.css     | Styles for the custom interface.                        |
| skills/    | Bundled skill folders.                                  |
| assets/    | Local images and other app assets.                      |

Entry filenames are fixed. Do not add a configurable entry-point field.

## Agent and conversations

**agent** declares the assistant and its model requirements. **sessions** is **many** for multiple conversations or **one** for a single conversation. **projects: true** is available with **sessions: "many"**.

**inference** declares the models the app's own operations need, by slot name. Each slot names a **task** (chat, image, music, speech, transcription, embedding or rerank), whether it is **required**, and **models**: the models that can serve the task, first preference first. Each model is a Hugging Face **repo** and one **file** in it, with an optional **projector**, **companions** for roles the repository does not supply, and an optional **runtime**: the GitHub **repo** and release **build** tag of the runtime build the file needs, a fork of the family's runtime or an upstream release newer than the machine's. The Server installs the first model it can on its host, with the runtime build named for it, and that build becomes the family's active build. An agent's model block is a preference the platform matches against what the user has; a slot is a dependency the inference Server installs. Enabling the app shows what each slot installs and starts it; a required slot holds the app's dependent operations until its plan is ready, an optional one holds only its own. The backend runs a slot with `ctx.inference.run(slot, request)`, where the request is the Server route's own body for the task, without the model, and the answer is that route's JSON, with audio as `{ wavBase64 }`. Removing the app deletes its plans and keeps the models in the Server's library.

For a host-drawn transcript, declare **contributes.main.kind: "core-session"**. A custom main view uses **"own"** and a UI renderer.

## Capabilities and disclosures

**uses** lists SDK capabilities. Request only what the app uses; optional context methods are absent without the corresponding capability.

**disclosures.network** lists network destinations. **disclosures.pathsOutsideDataRoot** describes outside paths the app may request. A disclosure is not a filesystem grant: users still decide which resources to grant.

See [permissions for extensions](/docs/developers/apps/permissions).

## Tools and connectors

Declare tools in **tools** before registering their bodies. Each tool states its name, title, description and whether it is **mutating** or **outbound**.

**publishes: { "connector": "my-tools" }** makes declared tools available as an app-backed connector. **recommends** suggests connectors for the app; it does not attach or authorize them.

## UI contributions

**contributes.panels** declares custom panels. **contributes.corePanels** can request **files**, **diff**, **terminal** and **browser**.

Declare every contributed ID in the manifest. The backend and UI bind implementations to those IDs; they do not invent additional surfaces at runtime.

## Contract versions

An app targets one API major. Treat a major mismatch as an incompatibility and update the app for the platform it will run on.

Changing permissions or other consented facts can require renewed enablement. Check the resulting request in the real UI as part of reviewing your extension.
