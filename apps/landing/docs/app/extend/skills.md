---
title: Use skills
description: Give an agent reusable instructions for a recurring task.
---

A skill is a folder with a **SKILL.md** file containing instructions. Use one to teach an app's agent a repeatable workflow, a writing style or a way to handle a particular kind of file.

Skills provide guidance. The agent still needs the tools and permissions required to follow it.

## Use a skill in a conversation

Type **/** at the start of a line in the composer. After the composer's own commands, the menu lists the skills this app's agent can use; pick one, and it becomes a chip in your message ([Commands and skills with /](/docs/app/use/composer#slash)). Then add the material or details for your task:

> /meeting-summary Turn these notes into decisions, action items and open questions.

An agent also picks a relevant skill up on its own from its description, and reads its instructions when it needs them.

## See installed skills

Open **Settings → Skills**. Each row shows a skill with its description; select one to see where it comes from, its folder and its full instructions. A skill comes from your own skills folder, which every app's agent can use, or from an enabled app; the skill's page says which agents can use it.

If two skills have the same name, **Names claimed twice** shows which copy is in use: an app's own skill wins over yours. Give your own skills distinctive names to avoid that collision.

## Switch a skill on or off {#skill-switch}

A skill's page has the switch **Use this skill**. When it is on, the agent can follow the skill and the composer offers it after **/**. When it is off, no agent follows it and the composer does not offer it; the skill stays in its folder and in the list.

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

Hearthscale reads the skills folder when it needs it, so a new skill is available without a restart: check **Settings → Skills** and the **/** menu. For supporting files and app-bundled skills, see [Build a skill](/docs/developers/extensions/skills).
