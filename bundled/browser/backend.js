'use strict';
/**
 * The browser app's backend half (§7.11): eight tools over the shell's
 * own Chromium. The backend never touches a page itself — each tool emits
 * one command on the event stream, the client that owns the session's tab
 * executes it in the visible (or headless) webview, and the result comes
 * back over the app call pipe. That seam is why the tab and the tools may
 * sit on different machines.
 *
 * A bot check is never defeated: a challenge page raises the handoff ask,
 * the human takes the tab, and the command runs again. A read of a
 * signed-in origin carries a gate the core holds against the calling
 * app's per-origin grant.
 */
const { defineApp, p } = require('@hearthscale/app');

/** How long one command waits for a surface to answer it. */
const SURFACE_TIMEOUT_MS = 30000;

/** Titles that mark a page as a challenge only a human passes. */
const CHALLENGE = /just a moment|verify you are human|captcha|attention required|are you a robot/i;

let sequence = 1;
const pending = new Map();

module.exports = defineApp({
  async activate(ctx) {
    await ctx.call(async (name, body) => {
      if (name !== 'result' || !body || typeof body !== 'object') return null;
      const waiter = pending.get(body.cmdId);
      if (!waiter) return {};
      pending.delete(body.cmdId);
      clearTimeout(waiter.timer);
      if (body.error) waiter.reject(new Error(String(body.error)));
      else waiter.resolve(body);
      return {};
    });

    const send = (sessionId, op, args) =>
      new Promise((resolve, reject) => {
        const cmdId = `${Date.now().toString(36)}-${sequence++}`;
        const timer = setTimeout(() => {
          pending.delete(cmdId);
          reject(
            new Error('no surface answered the browser command — is a Hearthscale window open?'),
          );
        }, SURFACE_TIMEOUT_MS);
        pending.set(cmdId, { resolve, reject, timer });
        ctx.events
          .emit({ type: 'command', data: { cmdId, sessionId, op, args }, durable: false })
          .catch((e) => {
            pending.delete(cmdId);
            clearTimeout(timer);
            reject(e);
          });
      });

    // The handoff (§7.11): a challenge goes to the human with the visible
    // tab; on "done" the same command runs once more.
    const guarded = async (sessionId, op, args) => {
      let out = await send(sessionId, op, args);
      if (typeof out.title === 'string' && CHALLENGE.test(out.title)) {
        const answer = await ctx.ask({
          kind: 'handoff',
          session: sessionId,
          facts: {
            argumentsText: `"${out.title}" at ${out.url} looks like a check only you can pass. Take the browser tab, solve it, then approve to continue.`,
          },
        });
        if (answer && answer.allow) out = await send(sessionId, op, args);
      }
      return out;
    };

    const landed = (out) => `${out.title ? `"${out.title}" — ` : ''}${out.url ?? ''}`;
    /** Page content returns with the origin gate the client measured. */
    const gated = (out, text) => ({
      text,
      ...(out.origin
        ? { gate: { origin: out.origin, authenticated: out.authenticated === true } }
        : {}),
    });

    await ctx.tools.register({
      name: 'open',
      parameters: p.object(
        {
          url: p.string('The URL to open'),
          headless: p.boolean('Open without raising the panel or taking focus'),
        },
        ['url'],
      ),
      execute: async (args, run) => {
        const out = await guarded(run.sessionId, 'open', {
          url: String(args.url),
          headless: args.headless === true,
        });
        return `Opened ${landed(out)}`;
      },
    });

    await ctx.tools.register({
      name: 'goto',
      parameters: p.object({ url: p.string('The URL to navigate to') }, ['url']),
      execute: async (args, run) => {
        const out = await guarded(run.sessionId, 'goto', { url: String(args.url) });
        return `Now at ${landed(out)}`;
      },
    });

    await ctx.tools.register({
      name: 'read',
      parameters: p.object({}),
      execute: async (args, run) => {
        const out = await guarded(run.sessionId, 'read', {});
        return gated(out, `${landed(out)}\n\n${out.text ?? '(the page has no visible text)'}`);
      },
    });

    await ctx.tools.register({
      name: 'click',
      parameters: p.object(
        {
          selector: p.string('A CSS selector, or the visible text of a link or button'),
        },
        ['selector'],
      ),
      execute: async (args, run) => {
        const out = await guarded(run.sessionId, 'click', { selector: String(args.selector) });
        return `Clicked. Now at ${landed(out)}`;
      },
    });

    await ctx.tools.register({
      name: 'type',
      parameters: p.object(
        {
          selector: p.string('A CSS selector for the input'),
          text: p.string('The text to type, replacing the current value'),
          submit: p.boolean('Press Enter afterwards'),
        },
        ['selector', 'text'],
      ),
      execute: async (args, run) => {
        const out = await guarded(run.sessionId, 'type', {
          selector: String(args.selector),
          text: String(args.text),
          submit: args.submit === true,
        });
        return `Typed. Now at ${landed(out)}`;
      },
    });

    await ctx.tools.register({
      name: 'evaluate',
      parameters: p.object({ js: p.string('A JavaScript expression to run in the page') }, ['js']),
      execute: async (args, run) => {
        const out = await send(run.sessionId, 'evaluate', { js: String(args.js) });
        return gated(out, out.result ?? '(undefined)');
      },
    });

    await ctx.tools.register({
      name: 'screenshot',
      parameters: p.object({}),
      execute: async (args, run) => {
        const out = await send(run.sessionId, 'screenshot', {});
        if (!out.dataBase64) throw new Error('the surface returned no image');
        const { name } = await run.file(Buffer.from(out.dataBase64, 'base64'), 'png');
        return gated(out, `[image:${name}]`);
      },
    });

    await ctx.tools.register({
      name: 'close',
      parameters: p.object({}),
      execute: async (args, run) => {
        await send(run.sessionId, 'close', {});
        return 'The tab is closed.';
      },
    });
  },
});
