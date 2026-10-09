---
title: Logs
description: See what the Server does, and choose what its log keeps.
---

The **Logs** section of **API & access** shows the events of this Server session, from this computer and from others.

| Control                            | What it does                                                          |
| ---------------------------------- | --------------------------------------------------------------------- |
| **Server logs**                    | The live log. Filter it by event text, model or request id.           |
| **Follow latest events**           | Keeps the newest event in view. Turn it off to read back.             |
| **Clear view**                     | Clears the live view. The log files stay.                             |
| **Open logs folder**               | Opens the log files on this computer.                                 |
| **Redact request content in logs** | On unless you turn it off. Hides prompts, lyrics and request content. |
| **Verbose logs**                   | Adds debug detail. Runtime output appears only with redaction off.    |

Authentication headers are never recorded. The log files are in the Server's [data folder](/docs/server/troubleshooting#data); read them before you share them.

The memory decisions also go to the log, so you can follow why a model or a job waited, got less of the graphics card or a shorter context, or was refused. See [Loaded models and memory](/docs/server/models/memory#view).
