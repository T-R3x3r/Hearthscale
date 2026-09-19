---
title: Use skills
description: Give Ash reusable instructions for a recurring task.
---

A skill is a folder with a **SKILL.md** file containing instructions. Use one to teach an app a repeatable workflow, a writing style or a way to handle a particular kind of file.

Skills provide guidance. The app still needs the tools and permissions required to follow it.

## Use a skill in a conversation

Type **/** at the beginning of a line in the composer. Select a skill to insert a request to use it, then add the material or details for your task.

> Use the meeting-summary skill: turn these notes into decisions, action items and open questions.

An app can also discover relevant skills from their descriptions and read their instructions when needed.

## See installed skills

Open **Settings → Skills**. Each row shows where the skill comes from: your skills folder or an enabled app. Select a skill to read its description and source information.

If two skills have the same name, Settings identifies which copy is in use. Give your own skills distinctive names to avoid that collision.

## Add your own skill

Create a folder inside the platform's **skills** directory, then add a **SKILL.md** file. The [data-location guide](/docs/app/settings/troubleshooting#data) lists the platform folder for each operating system.

```markdown title="skills/meeting-summary/SKILL.md"
---
name: meeting-summary
description: Turn meeting notes into decisions, action items and open questions.
---

Read the supplied notes. Separate confirmed decisions from suggestions.
List each action with its owner and due date when the notes provide them.
Mark missing owners and dates as unspecified.
Finish with questions that still need an answer.
```

Restart Hearthscale’s platform after adding the folder, then check Settings → Skills and the skill menu. For supporting files and app-bundled skills, see [Build a skill](/docs/developers/extensions/skills).
