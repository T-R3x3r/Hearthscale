---
title: Surface commands
description: Control your app's web page from a tool function.
---

Use surface commands to control your app's web page from a tool: navigate to a URL, run a script, click, type and press keys, take a screenshot, show the page or close it. The desktop window associated with the conversation executes each command and returns its result.

## Requirements

- `surface` in the manifest's `uses`, which gives the backend `ctx.surface`.
- A surface of your app that shows a web page: the first surface, in the manifest's order, placed in the `rail` or a `tab`. A `web` surface is that page itself; a view's tab has its [web page](/docs/developers/views/web) too, which the view shows in its `web` slot. An app with neither is refused: the app places no surface with a web page in a tab.
- A tool call inside a conversation. Commands outside a tool call fail with `capability.denied: surface.command runs inside a tool call`; calls without a conversation fail with `surface.command runs inside a session`. Declare the tool `outbound` for every command except `show`, which any tool may send.
- A desktop window with an open event stream: the window that posted the conversation's newest message, or the first eligible window that read the conversation if no executor is live. If no window has read the conversation, as can happen when your backend creates it, the command waits for a window until the tool call is cancelled or times out. Once dispatched, the window has 120 seconds to answer.

## Send a command {#send-one}

```javascript
const page = await ctx.surface.command('navigate', { url: 'https://example.com/docs' });
const text = await ctx.surface.command('evaluate', {
  js: 'document.body.innerText.slice(0, 2000)',
});
return [{ kind: 'text', text: JSON.parse(String(text.result)) }];
```

`ctx.surface.command(op, args)` resolves with the window's result or rejects with the error it encountered.

## Commands {#the-commands}

| Command      | Arguments         | Result                                                                                                                                                                                                                                                                                                                                     |
| ------------ | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `navigate`   | `{ url }`         | Loads an `http://` or `https://` address whose host the app declares, and waits for the page to load, for up to 20 seconds. An address the page already shows does not load again.                                                                                                                                                         |
| `evaluate`   | `{ js, settle? }` | Evaluates the JavaScript expression `js` in the page and awaits promises. Returns the value as JSON text in `result`, truncated at 20,000 characters with a note of the full length. Your tool parses that text. Set `settle` for scripts that may navigate; the command waits up to 8 seconds for loading to settle after the script.     |
| `click`      | `{ x, y }`        | Presses and releases the left button at a point of the page's viewport, in CSS pixels, as `getBoundingClientRect` measures them in the page's main frame. The command waits up to 8 seconds for a navigation the click starts.                                                                                                             |
| `type`       | `{ text }`        | Types the text into the element that has focus, one key at a time; a line break presses Enter.                                                                                                                                                                                                                                             |
| `press`      | `{ key }`         | Presses a key, such as `Enter`, `Tab`, `Escape`, `ArrowDown`, `Space` or one character, or a combination such as `Control+a` or `Shift+Tab`. Combinations that paste, such as `Control+v` and `Shift+Insert`, are refused, because the page may not read the clipboard. The command waits up to 8 seconds for a navigation the key starts. |
| `screenshot` | none              | A screenshot stored in the conversation, with its asset ID in `asset`.                                                                                                                                                                                                                                                                     |
| `show`       | none              | Brings the loaded page to the front without reloading it. A discarded tab must load again.                                                                                                                                                                                                                                                 |
| `close`      | none              | Closes the conversation's page and returns an empty object.                                                                                                                                                                                                                                                                                |

Every result except `close` includes `url` and `title` after the command, plus `shown` to indicate whether the page is shown.

The page receives `click`, `type` and `press` as the browser's own input: its events are trusted, they run their default actions, such as focusing a field or submitting a form, and they work while the page is hidden and the window does not have focus. Before `type` and `press`, the page takes the focus inside the window, as a click into it does, so the keys reach the page even when the person last used another part of the window. Use them for pages that ignore events a script dispatches, such as menus that open when the pointer goes down. To click an element, scroll it into view with `evaluate`, take the middle of its box and send `click` with that point.

## Page selection {#which-page-a-command-drives}

Each conversation tracks the tab its commands control. For a `web` surface, commands use that tab, then an existing tab of the surface, or open the surface beside the conversation if neither exists. The page is shown.

For a view surface, `navigate` creates a hidden, muted page if the conversation has no tab yet. Call `show` to display that same tab beside the conversation. Before the first `navigate`, `evaluate`, `screenshot` and `show` adopt a loaded page from an existing tab of the view, preferring a visible tab. Without one, they fail.

The user and your tools interact with the same page: user input is visible to subsequent commands, and command results are visible to the user. During a turn, the page stays loaded and runs at full speed even when hidden. Hidden pages belong to the window and end when Hearthscale restarts.

## Permissions {#consent}

Surface commands use the tool call's permission check at the conversation app's permission level. **Supervised** shows the tool's approval card, **Auto** reviews tools that change data or make outbound calls, and **Full access** allows them. There is no separate approval card for the site. If the page needs user input, such as a sign-in, call `show` and ask the user with `ctx.ask`.
