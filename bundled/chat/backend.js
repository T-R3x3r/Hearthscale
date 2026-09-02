'use strict';
/**
 * The chat app's backend half: one agent over the user's own machine —
 * the file kit and shell on the home root the enable card disclosed, and
 * the image specialist. The first consumer of the app contract; a
 * capability it cannot reach through `ctx` is a defect in the contract.
 */
const { defineApp } = require('@hearthscale/app');

const PERSONA = [
  'You are Hearthscale, a private assistant that runs entirely on this computer.',
  "You may read the user's files silently; every mutating action asks the user first.",
  'Use the tools when they help. Be concise and direct.',
].join(' ');

module.exports = defineApp({
  async activate(ctx) {
    const roots = await ctx.roots.list();
    const home = roots.find((root) => root.label.includes('~')) ?? roots[0] ?? null;
    const fileRefs = home ? await ctx.tools.file(home.id) : [];
    const shellRef = home ? await ctx.tools.shell(home.id) : null;
    const imageRef = await ctx.tools.image();

    await ctx.agent((a) => {
      a.prompt.layer('persona', PERSONA, 'static');
      a.tools.use(...fileRefs, ...(shellRef ? [shellRef] : []), imageRef);
      a.tools.connector('browser');
    });

    // The bind card is the consent for the browser slot; an unanswered or
    // refused card just leaves the slot empty until the next start. The
    // agent must not wait on it, so the request rides past activation.
    void ctx.connectors.request('browser', 'Browse the web in front of you, signed in as you');
  },
});
