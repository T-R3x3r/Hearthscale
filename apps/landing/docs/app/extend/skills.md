---
title: Use skills
description: Give an agent reusable instructions for a recurring task.
---

A skill is a folder with a `SKILL.md` file of instructions. Use a skill to teach an app's agent a workflow you repeat, a writing style, or how to handle a kind of file.

A skill only gives instructions. The agent still needs the tools and permissions to follow them.

## Use a skill in a conversation

Type **/** at the start of a line in the composer. The menu lists the composer's commands first, then the skills this app's agent can use. Pick a skill, and it becomes a chip in your message ([Commands and skills with /](/docs/app/use/composer#slash)). Then add the material or the details of your task:

> /meeting-summary Turn these notes into decisions, action items and open questions.

An agent can also select a skill automatically when its description fits the task, then read the instructions when needed.

## See installed skills

Open **Settings → Skills**. Each row shows a skill and its description. Select one to see where it comes from, its folder and its full instructions.

Skills come from your own skills folder or from enabled apps. Every app's agent can use skills in your own folder. The skill's page shows which agents can use it.

If two skills have the same name, **Names claimed twice** shows which copy is in use. An app's skill wins over yours, so give your own skills distinctive names.

## Switch a skill on or off {#skill-switch}

A skill's page has the switch **Use this skill**. When it is on, agents can follow the skill, and the composer lists it after **/**. When it is off, no agent follows it, and the composer does not list it. The skill stays in its folder and in the list.

## Add your own skill

Create a folder in the `skills` folder of Hearthscale's [data folder](/docs/app/settings/troubleshooting#data), and add a `SKILL.md` file to it. The data folder is in a different place on each operating system.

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

Hearthscale reads the skills folder on demand, so a new skill is available without a restart. Check that it shows in **Settings → Skills** and in the **/** menu. For supporting files, and for skills that come with an app, see [Build a skill](/docs/developers/extensions/skills).
