---
title: Surface commands
description: Drive your app's web page from a tool body.
---

A surface command lets a tool drive your app's web page in the desktop window the conversation runs in: load an address, run a script, take a screenshot, show the page or close it. The window executes the command and answers what it saw.

## Requirements

- `surface` in the manifest's `uses`, which gives the backend `ctx.surface`.
- A surface of your app that shows a web page: the first surface, in the manifest's order, placed in the `rail` or a `tab`. A `web` surface is that page itself; a view's tab has its [web page](/docs/developers/views/web) too, which the view shows in its `web` slot. An app with neither is refused: the app places no surface with a web page in a tab.
- A call of a tool: the command runs inside the tool body that sends it. The tool is declared `outbound`, except for `show`, which reaches no network, so any tool may send it.
- A desktop window that runs it: the window that posted the conversation's newest message, else the first that read the conversation. A command in a conversation no window has read, such as one your backend started, waits until a window opens it. A window has 120 seconds to answer.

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

| Command      | Arguments         | Answer                                                                                                                                                                                                                                                                                                                                                |
| ------------ | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `navigate`   | `{ url }`         | Loads an `http://` or `https://` address whose host the app declares, and waits for the page to load, for up to 20 seconds. An address the page already shows does not load again.                                                                                                                                                                    |
| `evaluate`   | `{ js, settle? }` | Evaluates `js`, one JavaScript expression, in the page, waits for it when it is a promise, and answers its value in `result` as JSON text, which your tool parses, cut at 20,000 characters with a note of the full length. With `settle`, the command waits up to 8 seconds for the page to settle after the script, for a script that may navigate. |
| `screenshot` | none              | A picture of the page, as the asset id in `asset`, kept in the conversation.                                                                                                                                                                                                                                                                          |
| `show`       | none              | Brings the page to the front for the person, as it is: nothing loads again.                                                                                                                                                                                                                                                                           |
| `close`      | none              | Closes the conversation's page, and answers an empty object.                                                                                                                                                                                                                                                                                          |

Every other answer carries `url` and `title`, the page's address and title after the command, and `shown`: whether the person sees the page.

## Which page a command drives

Each conversation has a page of its own. For a `web` surface, the commands drive the surface's tab: the conversation's tab, else a tab of the surface already shown, else the surface opened beside the conversation; the page always shows.

For a view, the first `navigate` with no page of the conversation opens one that stays hidden and muted until `show`, which opens the view's tab beside the conversation. Before the first `navigate`, `evaluate`, `screenshot` and `show` take the page the person has open in a tab of that view, and with none open, they fail.

What the person types, clicks or scrolls in a page that shows is what your next command reads, and what your commands do is what the person sees when they look. While a turn runs, the page it drives runs at full speed, also out of sight. A hidden page the agent drives lives in the window, so a restart of Hearthscale ends it.

## Consent

A surface command runs inside the tool that sends it, so the tool's own consent covers it, at the level of the conversation's app: under **Supervised** the tool's card asks, **Auto** sends a tool that changes something or reaches out to the review, and **Full access** runs it. No card asks about the page's site: when a page needs the person, such as for a sign-in, the tool shows the page with `show` and asks with `ctx.ask`.
