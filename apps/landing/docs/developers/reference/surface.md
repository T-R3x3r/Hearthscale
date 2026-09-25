---
title: Surface commands
description: Drive a tab of the person's browser from a tool body.
---

A surface command lets a tool drive a browser tab in the desktop window the conversation runs in: open a page, navigate, run a script, take a screenshot, show the tab or close it. The window executes it, in a tab of its own for the session, and answers what it saw. The person's signed-in browser profile is behind a card, once per origin.

## Requirements

- `surface` in the manifest's `uses`.
- The tool that sends the command is declared `outbound`.
- The conversation runs in a desktop window that offers commands. A conversation started while every window is closed waits until one opens.

## Send one

```javascript
const page = await ctx.surface.command('open', { url: 'https://example.com/docs' });
const text = await ctx.surface.command('evaluate', {
  js: 'document.body.innerText.slice(0, 2000)',
});
return [{ kind: 'text', text: String(text.result) }];
```

`ctx.surface.command(op, args)` resolves with the window's answer, or rejects with the error the window met, or with the refusal when the page's origin is one the person did not allow.

## The commands

| Command      | Arguments         | Answer                                                                                                              |
| ------------ | ----------------- | ------------------------------------------------------------------------------------------------------------------- |
| `open`       | `{ url }`         | Opens the session's tab on the address, in the background.                                                          |
| `navigate`   | `{ url }`         | Moves the tab to the address.                                                                                       |
| `evaluate`   | `{ js, settle? }` | Runs the script in the page and answers its value as `result`, capped. `settle` waits for the page to settle first. |
| `screenshot` | none              | A picture of the tab, as the asset id in `asset`.                                                                   |
| `show`       | none              | Brings the tab into the window's browser panel for the person.                                                      |
| `close`      | none              | Closes the session's tab.                                                                                           |

Every answer carries `url`, `title`, `origin` and `authenticated`: the page's address and title after the command, and whether the person is signed in there.

## Consent

Under **Supervised**, an `open` or `navigate` to an origin where the person is signed in raises a card the first time; the yes covers that origin for the app. **Auto** reviews the command, and **Full access** runs it. A tool's answer may name the origins it touched under `origins`, so the transcript shows them.

The tab belongs to the session: it closes with the conversation, and the person can take it over at any time by showing it. See [Browse with Ash](/docs/app/use/browser) for what the person sees.
