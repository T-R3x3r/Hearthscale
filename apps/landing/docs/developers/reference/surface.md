---
title: Surface commands
description: Drive a browser tab in the conversation's window from a tool body.
---

A surface command lets a tool drive a browser tab in the desktop window the conversation runs in: load a page, run a script, take a screenshot, show the tab or close it. The window executes it, in a tab of its own for the session, and answers what it saw.

## Requirements

- `surface` in the manifest's `uses`.
- The tool that sends the command is declared `outbound`. `show` is the exception: showing the tab reaches no network, so any tool may send it.
- A desktop window that offers commands runs them: the window whose chat or app page last posted to the conversation, or else the first that read it. A command in a conversation no window has read, such as one your backend starts or one started while every window is closed, waits until the person opens the conversation or your app's page reads it.

## Send one

```javascript
const page = await ctx.surface.command('navigate', { url: 'https://example.com/docs' });
const text = await ctx.surface.command('evaluate', {
  js: 'document.body.innerText.slice(0, 2000)',
});
return [{ kind: 'text', text: JSON.parse(String(text.result)) }];
```

`ctx.surface.command(op, args)` resolves with the window's answer, or rejects with the error the window met.

## The commands

| Command      | Arguments         | Answer                                                                                                                                                                                                                                                                                                                       |
| ------------ | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `navigate`   | `{ url }`         | Loads an `http://` or `https://` address in the session's tab, and fails for any other. When the agent has no tab yet, it opens one that stays hidden and muted until `show`, also while the person has a browser tab open; a tab already shown comes to the front of the window's panel.                                    |
| `evaluate`   | `{ js, settle? }` | Runs the script in the page and answers its value in `result` as JSON text, which your tool parses, cut at 20,000 characters with a note of the full length. With `settle`, the command waits after the script for the page to settle, for a script that may navigate; `result` still comes from the page the script ran in. |
| `screenshot` | none              | A picture of the tab, as the asset id in `asset`.                                                                                                                                                                                                                                                                            |
| `show`       | none              | Brings the tab into the window's right panel for the person, with the page as it is: nothing loads again, and the page's sound is turned on.                                                                                                                                                                                 |
| `close`      | none              | Closes the session's tab, and answers an empty object.                                                                                                                                                                                                                                                                       |

Every other answer carries `url` and `title`, the page's address and title after the command, and `shown`: `true` while the tab is in the conversation's panel, where the person sees it with the conversation, and `false` while it stays hidden until `show`.

Before the agent's first `navigate`, `evaluate`, `screenshot` and `show` take the browser tab the person has open in the conversation's panel, which becomes the agent's tab; with none open, they fail.

## One page per tab

Each tab is one live page in the window. What the person types, clicks or scrolls in a shown tab is what your next command reads, and what your commands do in the page is what the person sees when they look, also while the conversation is not on screen. The page stays loaded until its tab closes, its conversation is archived or deleted, or Hearthscale quits. A conversation restored from the archive opens the tabs of its panel at their addresses again.

When the person closes the agent's tab or archives the conversation, the agent's page is gone. The next `navigate` opens a new hidden tab, and `evaluate`, `screenshot` and `show` take the person's open browser tab, as before the agent's first command.

While a turn runs, the pages it drives run at full speed, also out of sight. Between turns, a page out of sight runs as a background page, with its timers slowed.

## Consent

A surface command runs inside the tool that sends it, so the tool's own consent covers it, at the level of the conversation's app: under **Supervised** the tool's card asks, **Auto** reviews a tool that changes something, and **Full access** runs it. Browsing a site is allowed at Auto and Full access. No card asks about the page's site: when a page needs the person, such as a sign-in, the tool hands the tab over with `show` and asks with `ctx.ask`.

The tab belongs to the session, and its page ends when the conversation is archived or deleted. The person sees a hidden tab only after `show`, and once it is shown, they can take it over at any time. See [Browse with an agent](/docs/app/use/browser) for what the person sees.
