---
title: Logs
description: View Server events and choose what to include in logs.
---

The **Logs** section of **API & access** shows events from the current Server session, including requests from this computer and other computers.

| Control                            | What it does                                                       |
| ---------------------------------- | ------------------------------------------------------------------ |
| **Server logs**                    | The live log. Filter it by event text, model or request id.        |
| **Follow latest events**           | Keeps the newest event in view. Turn it off to read back.          |
| **Clear view**                     | Clears the live view. The log files stay.                          |
| **Open logs folder**               | Opens the log files on this computer.                              |
| **Redact request content in logs** | On by default. Hides prompts, lyrics and request content.          |
| **Verbose logs**                   | Adds debug detail. Runtime output appears only with redaction off. |

Authentication headers are never recorded. The log files are in the Server's [data folder](/docs/server/troubleshooting#data); read them before you share them.

Memory decisions are also logged. They explain why a model or job waited, used less graphics memory or a shorter context, or was refused. See [Loaded models and memory](/docs/server/models/memory#view).
