---
title: Permissions for extensions
description: Ask for the capabilities and resources your extension actually needs.
---

Hearthscale separates what an app declares from the resources a person grants it. Keep both narrow enough to explain in plain language.

## Declare capabilities

Add capabilities to **uses** in the manifest before calling their SDK methods.

| Capability     | Exposes                                            |
| -------------- | -------------------------------------------------- |
| roots          | Requests for user-selected file and folder access. |
| tools.file     | Core file tools for a granted root.                |
| tools.shell    | A core shell tool for a granted root.              |
| secrets        | The app's secret storage.                          |
| sessions       | Access to the app's own sessions.                  |
| memory.session | Session-scoped storage.                            |
| scheduler      | The app's own schedules.                           |
| notifications  | Notifications from the app.                        |

Other capabilities have broader scope. For example, **scheduler.all** manages schedules across apps and belongs in a schedule-management app, not every extension that wants a timer.

## Request a folder

A root request identifies the purpose and desired access. The result is an opaque ID, not a filesystem path.

```javascript
const root = await ctx.roots.request(
  'Reference documents',
  'Read the documents used to answer questions.',
  'read',
  'folder',
);

if (root === null) return;

const files = await ctx.tools.file(root);
await ctx.agent((agent) => {
  agent.tools.use(...files);
});
```

This fragment requires **roots** and **tools.file** in **uses**, and disclosures that permit the requested location. Run user-dependent requests after activation, such as in **ctx.onReady**, rather than waiting for a person inside the activation deadline.

Handle **null** as a refusal. Do not substitute another folder.

## Work through the provided APIs

Use granted roots, file handles and core tools for user data. Use **ctx.store** for app state and **ctx.secrets** for credentials. A path mentioned in a prompt is not proof that the app has access to it.

Do not put the platform token in **ui.js** or ask a custom view to call privileged platform routes directly. Its **AppClient** bridge carries the app's identity.

## Make requests understandable

Explain the purpose of each capability in the app description and onboarding. Declare network destinations and outside paths honestly. The enable screen and subsequent approval cards should match what the app actually does.

A disclosure tells the platform what the app may ask for. It does not silence every later request.

## Respect the decision

The platform decides consent. A refusal, cancellation or unavailable capability is a real outcome your app must handle.

A permission level controls conversation actions. It does not authorize an extension to silently enable another app, attach a connector or approve a Server connection.
