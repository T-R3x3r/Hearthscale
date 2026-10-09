---
title: Pages an agent makes
description: Let an agent show you a small web page it wrote, such as a chart, a calculator or a quiz, right in the conversation.
---

The **Artifacts** app lets an agent show you a page it wrote: a chart of your numbers, a small calculator, a checklist you can tick, a quiz. Install it from the [Marketplace](/docs/marketplace). Artifacts has no button on the rail: it is a [headless app](/docs/app/use/apps#headless) that every app with an agent can use.

> Make me a page with a tip calculator: the bill, the tip in percent and the number of people.

The transcript shows the step as "Show a page you wrote", and the page appears under it, ready to use.

:::figure{caption="A tip calculator under its step. Hearthscale's bar names Artifacts and holds Open in a tab and Open over the chat; the page's own bar holds Run again."}
![An Ash conversation with a tip calculator page under the reply's step, the bar with Artifacts and two buttons above it, and the page's bar with its title and Run again, then the bill, the tip, the number of people and the amount each person pays.](/docs/images/artifact-light.jpg)
:::

## Use the page {#use}

The page works like any web page, but it is kept apart from everything else: it cannot reach the internet, your files or the conversation, and nothing on it goes back to the agent. **Run again** starts it from the beginning.

The bar above the page offers **Open in a tab**, which moves the page into a tab of its own beside the conversation, named after the page, and **Open over the chat**, which shows it large over the tile. Over the chat, **Back to the chat** or **Escape** puts it back under its step; in a tab, closing the tab does. The page keeps its state through each move.

To change the page, ask the agent: it writes the whole page again, and the new one appears under the new step. Earlier pages stay where they were.
