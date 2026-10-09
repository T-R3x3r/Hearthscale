---
title: Build a skill
description: Package clear instructions and supporting files for a repeatable workflow.
---

A skill is a folder containing `SKILL.md`. Its name and description help the agent decide when to read it; its body explains how to do the task. The agent reads the body only when it needs it, so a skill costs one line of the prompt until then.

The [Agent Skills specification](https://agentskills.io/specification) describes the portable format. State any Hearthscale tools your instructions rely on.

## Create the folder

```text
meeting-summary/
  SKILL.md
  references/
    example.md
```

Supporting files are optional. Include them when they add useful detail without making the main instructions hard to scan. The agent reaches the folder as a read-only root of its own, so `references/` and `scripts/` beside `SKILL.md` resolve.

## Write the instructions

```markdown title="SKILL.md"
---
name: meeting-summary
description: Summarize meeting notes into decisions, owners and open questions.
---

Read the notes supplied with the request.

Write three sections:

1. Decisions that were explicitly agreed.
2. Action items, with owners and dates where stated.
3. Questions that need an answer.

Do not turn a suggestion into a confirmed decision.
Use "not specified" when an owner or date is missing.
Read references/example.md for an example of the output format.
```

The front matter is one `key: value` per line: `name`, which defaults to the folder name, and `description`; other keys are ignored. The agent's prompt carries only the first sentence of the description, so say there when the skill is useful. The rest can give its inputs, the expected result and any important limits; Settings shows the whole description. A skill cannot give the agent tools or permissions the app does not have.

## Bundle it with an app

Put skill folders under `skills/` in the app's folder, and name that folder in the agent's `skills`:

```json title="app.json"
"agent": {
  "name": "Notes",
  "model": { "kind": "chat" },
  "skills": ["skills"]
}
```

`hearthscale dev` and `hearthscale pack` copy `skills/` into the build and leave other folders out, so name `skills` or a folder inside it: a manifest that names another folder fails with words such as `"agent.skills" names notes, which holds no SKILL.md`. Each agent carries the skills of the folders its own `skills` names. Hearthscale reads those folders at every turn: after you add a skill to a linked app, or change a skill's description, send a message, and the next turn carries it, in a conversation already open too.

To let other apps' agents read the same skills, name the folder under `capabilities.skills` as well. Every agent of another enabled app then carries them after its own and the person's, read-only, where no skill of the same name comes first; a headless app's skills reach only the apps it is attached to.

## Install it for yourself

To give a skill to every app's agent, put its folder in `skills` inside the [platform data folder](/docs/developers/start/workflow#data), such as `%LOCALAPPDATA%\Hearthscale\platform\skills` on Windows. The folder is read at every turn, so the next message carries a skill you add.

**Settings → Skills** lists the skills of your skills folder and of every enabled app, with the app or folder each comes from, under its name in words: `meeting-summary` shows as "Meeting summary". When two sources hold the same name, the list shows one copy and names the others under **Names claimed twice**. Each agent carries its own app's copy of a name, and the copy in your skills folder only when its app has none. A skill's page has a switch: a skill the person switches off is carried by no agent and offered by no composer, and Settings still lists it.

:::figure{caption="Settings → Skills, with a skill that an app ships."}
![The Skills page listing Meeting summary, Summarize meeting notes into decisions, owners and open questions, from the app Caller.](/docs/images/dev-skills.jpg)
:::

## Use it

The agent picks a skill up on its own when a request matches its description. A person can also type `/` in the composer: the menu lists the composer's commands, then the skills this app's agent carries, and a picked skill reaches the agent with the message as an instruction to read its `SKILL.md` first. Naming it in words works too: "Use the meeting-summary skill on these notes."

Try the skill through the real conversation. Give it incomplete input as well as a normal task, and check that it asks for what is missing, uses the tools it has, and produces the format you intended.
