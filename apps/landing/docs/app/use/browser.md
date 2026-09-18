---
title: Browse with Ash
description: Research a question and open the pages behind the answer.
---

The Browser plugin gives an app tools for reading and interacting with websites. Attach its connector to the app in [settings](/docs/app/extend/connectors#attach) before asking for a browsing task.

## Ask for research

Give Ash a question and the kind of evidence you need.

> Find the official documentation for this library's timeout option. Explain what it controls and include the source link.

The agent can read pages in the background. Ask it to **show the page** when you want to inspect a site in the browser panel.

## Open a page yourself

Open the **Browser** panel, or press **Ctrl+T** to create a browser tab. Click its address to enter a URL. Use the browser menu for **Find in page**, zoom, **Print…**, or **Open in your browser**.

## Signed-in websites

A browsing task may use your signed-in browser profile. Hearthscale handles that access through the app's [permissions](/docs/app/settings/permissions). A website that needs a login or a human check can hand the tab back to you.

Complete sign-in yourself, then tell the agent when it can continue. Read any approval card for an action that changes something or sends data to a site.

## If browsing is unavailable

Check that the Browser plugin is enabled and its connector is attached to the app. A connector switched off in the composer is unavailable for that conversation.

See [connectors and plugins](/docs/app/extend/connectors) for the difference between installing a tool and letting an app use it.
