---
title: Surface commands
description: Drive a browser tab in the conversation's window from a tool body.
---

A surface command lets a tool drive a browser tab in the desktop window the conversation runs in: open a page, navigate, run a script, take a screenshot, show the tab or close it. The window executes it, in a tab of its own for the session, and answers what it saw.

## Requirements

- `surface` in the manifest's `uses`.
- The tool that sends the command is declared `outbound`. `show` is the exception: showing the tab reaches no network, so any tool may send it.
- The conversation runs in a desktop window that offers commands. A conversation started while every window is closed waits until one opens.

## Send one

```javascript
const page = await ctx.surface.command('open', { url: 'https://example.com/docs' });
const text = await ctx.surface.command('evaluate', {
  js: 'document.body.innerText.slice(0, 2000)',
});
return [{ kind: 'text', text: String(text.result) }];
```

`ctx.surface.command(op, args)` resolves with the window's answer, or rejects with the error the window met.

## The commands

| Command      | Arguments         | Answer                                                                                                                                                                                                                                 |
| ------------ | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `open`       | `{ url }`         | Opens the session's tab on the address, in the background.                                                                                                                                                                             |
| `navigate`   | `{ url }`         | Moves the tab to the address.                                                                                                                                                                                                          |
| `evaluate`   | `{ js, settle? }` | Runs the script in the page and answers its value as `result`, capped. With `settle`, the command waits after the script for the page to settle, for a script that may navigate; `result` still comes from the page the script ran in. |
| `screenshot` | none              | A picture of the tab, as the asset id in `asset`.                                                                                                                                                                                      |
| `show`       | none              | Brings the tab into the window's right panel for the person.                                                                                                                                                                           |
| `close`      | none              | Closes the session's tab, and answers an empty object.                                                                                                                                                                                 |

Every other answer carries `url` and `title`: the page's address and title after the command.

## Consent

A surface command runs inside the tool that sends it, so the tool's own consent covers it, at the level of the conversation's app: under **Supervised** the tool's card asks, **Auto** reviews a tool that changes something, and **Full access** runs it. Browsing a site is allowed at Auto and Full access. No card asks about the page's site: when a page needs the person, such as a sign-in, the tool hands the tab over with `show` and asks with `ctx.ask`.

The tab belongs to the session: it closes with the conversation, and the person can take it over at any time by showing it. See [Browse with Ash](/docs/app/use/browser) for what the person sees.
