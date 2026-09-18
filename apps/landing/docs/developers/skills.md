---
title: Build a skill
description: Package clear instructions and supporting files for a repeatable workflow.
---

A skill starts with a folder containing **SKILL.md**. Its name and description help the agent decide when to read it. Its body explains how to perform the task.

The [Agent Skills specification](https://agentskills.io/specification) describes the portable format. Keep Hearthscale-specific tool requirements explicit in your instructions.

## Create the folder

```text
meeting-summary/
  SKILL.md
  references/
    example.md
```

Supporting files are optional. Include them when they add useful detail without making the main instructions hard to scan.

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

Describe when the skill is useful, its inputs, the expected result and any important constraints. A skill should not claim permissions or tools that the app does not have.

## Install for your own use

Put the folder under **platform/skills** in the [platform data location](/docs/app/settings/troubleshooting#data). Restart Hearthscale's platform after adding a skill so discovery reads the folder.

Open **Settings → Skills** to check its name, description and source. In a conversation, type **/** at the start of a line to select it.

## Bundle with an app

Place skill folders under your app's **skills/** directory. Hearthscale discovers that directory when the app host starts.

For another directory inside the app, register it while composing the agent:

```javascript
await ctx.agent((agent) => {
  agent.skills.fromFolder('workflows');
});
```

Paths are relative to the app folder. Rebuild and reload the app after changing its bundled skill set.

## Avoid name collisions

Choose a distinctive name. When multiple sources provide the same name, **Settings → Skills** identifies the copy in use. Check that listing if the agent follows a different version than the one you edited.

## Check the experience

Try the skill through the real conversation UI. Give it incomplete input as well as a normal task. Confirm that it asks for missing information, uses available tools and produces the format you intended.
