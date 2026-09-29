---
title: Browse with an agent
description: Let an agent research the web, show you the pages behind its answer, and hand a page to you when it needs you.
---

The Browser plugin gives agents tools to search the web, read pages and act on them. Install it from the [Marketplace](/docs/marketplace), which also offers it when you install Ash. Once enabled, it is attached to every app with an agent, and you can detach it from one app on that app's settings page ([Plugins](/docs/app/use/apps#plugins)).

## Ask for research

Give the agent a question and the kind of evidence you need.

> Find the official documentation for this library's timeout option. Explain what it controls and include the source link.

The agent searches with Google unless you ask for another search engine, and reads pages in the background, with their sound off. Its steps show in the transcript in plain words, such as "Search the web", "Go to a page" and "Click on the page". Ask it to show you the page when you want to see it: the page opens in a browser tab of the [right panel](/docs/app/use/panels#browser), marked "An agent is driving this tab" for as long as the tab stays open.

The page you see is the page the agent works in, with what it typed and where it scrolled, and nothing loads again. What you do in that tab, such as filling in a field, is what the agent reads next. Your browser tabs keep their pages while you switch conversations or open Settings, until you close the tab, archive or delete the conversation, or quit Hearthscale. When you close the agent's tab, its page is gone, and the agent opens a new one when it goes to a page or searches again. Until then, when it reads or shows a page, it takes a browser tab you have open in the conversation, the one in front if that is a browser tab, and marks it as driven by the agent.

At **Supervised**, a browser tool that reaches the web asks you before it runs: **Allow once**, or **Always allow** that tool under **More**. At **Auto** nothing asks, and each of those steps is reviewed first. At **Full access** nothing asks and nothing is reviewed ([Permission levels](/docs/app/settings/permissions#level)).

## Signed-in websites

The agent browses as you: it uses the sign-ins of the browser tabs in Hearthscale's right panel. The agent never types a password and never solves a check for you. When a page asks you to sign in, or looks like a check only a person can pass, the agent shows you the tab with a request, "The page needs you to sign in" or "The page needs a human". Sign in or solve the check in the tab yourself, then press **Done**, and the agent continues. **Cancel** stops that step.

Read any request for an action that changes something or sends data to a site.

A site in a browser tab cannot use your camera, microphone or location, show notifications or read your clipboard.

## If browsing is unavailable

Check that the Browser plugin is installed and enabled under **Settings → Plugins**, and that it is attached to the app you use. A browsing task needs a Hearthscale window: a conversation started while every window is closed waits until one opens and shows it.
