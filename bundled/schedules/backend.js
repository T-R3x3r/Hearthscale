'use strict';
/**
 * The Schedules app's backend (§7.9, §7.11): the authoring surface for a
 * timer the core keeps. Its four tools serve agents — the core resolves
 * the subject from the running call, so a trigger created through a tool
 * belongs to the app whose turn called it, fires in that app's agent, and
 * is listed and revoked under that app's name. Its call handlers serve the
 * app's own page, which lists and authors every app's schedules under
 * `scheduler.all`, consented at enable.
 */
const { defineApp, p } = require('@hearthscale/app');

/** Where a trigger's fire lands, in the words the tools take. */
const WHERE = {
  here: 'in the conversation it was created in',
  named: 'in one conversation it reuses',
  new: 'in a new conversation each time',
};

/** One listed trigger as the model reads it. */
function describe(entry) {
  const when =
    entry.once !== undefined ? `once at ${entry.once}` : `${entry.spec} (${entry.timezone})`;
  const notes = [when, WHERE[entry.session]];
  if (entry.spent) notes.push('already fired');
  else if (entry.enabled === false) notes.push('paused');
  if (entry.declared) notes.push('declared in the app manifest, so only pausing and removal apply');
  if (entry.running) notes.push('running now');
  if (entry.nextRunAt) notes.push(`next fires ${entry.nextRunAt}`);
  if (entry.lastFiredAt) notes.push(`last fired ${entry.lastFiredAt}`);
  return `${entry.id} "${entry.title}" — ${notes.join(', ')}\n  ${entry.prompt}`;
}

/** The suggestions in an app's `extends.schedules` block, each one a
 *  title, a prompt and a rhythm; a block of another shape offers none. */
function suggestionsOf(app, data) {
  const list = data && typeof data === 'object' ? data.suggestions : null;
  if (!Array.isArray(list)) return [];
  return list.flatMap((s) => {
    if (!s || typeof s !== 'object') return [];
    if (typeof s.title !== 'string' || typeof s.prompt !== 'string') return [];
    if (!['daily', 'weekdays', 'weekly', 'monthly'].includes(s.repeat)) return [];
    return [
      {
        app,
        title: s.title,
        prompt: s.prompt,
        repeat: s.repeat,
        ...(typeof s.on === 'string' && { on: s.on }),
        ...(typeof s.at === 'string' && { at: s.at }),
      },
    ];
  });
}

module.exports = defineApp({
  async activate(ctx) {
    await ctx.tools.register({
      name: 'create',
      parameters: p.object(
        {
          id: p.string('A short kebab-case name for this schedule, unique among your own'),
          title: p.string('A few words naming the schedule, as a person reads it in a list'),
          spec: p.string(
            'A five-field cron expression: minute hour day-of-month month day-of-week. Name this or "once", never both',
          ),
          once: p.string(
            'One instant to fire at, as an ISO date-time. Name this or "spec", never both',
          ),
          timezone: p.string(
            "An IANA zone name to read the expression in; the machine's own zone when omitted",
          ),
          prompt: p.string('What you will be told when it fires'),
          session: {
            type: 'string',
            enum: ['here', 'new', 'named'],
            description: 'Where each fire posts',
          },
          catchUp: {
            type: 'string',
            enum: ['skip', 'once'],
            description: 'What to do about a window the computer slept through',
          },
          notify: {
            type: 'string',
            enum: ['all', 'failures', 'none'],
            description: 'Which fires tell the user: every one, only a failed one, or none',
          },
        },
        ['id', 'title', 'prompt', 'session', 'catchUp', 'notify'],
      ),
      execute: async (args) => {
        await ctx.schedule.create({
          id: String(args.id),
          title: String(args.title),
          ...(args.spec !== undefined && { spec: String(args.spec) }),
          ...(args.once !== undefined && { once: String(args.once) }),
          ...(args.timezone !== undefined && { timezone: String(args.timezone) }),
          prompt: String(args.prompt),
          session: args.session,
          catchUp: args.catchUp,
          notify: args.notify,
        });
        const zone = args.timezone === undefined ? '' : ` in ${String(args.timezone)}`;
        const when =
          args.once !== undefined
            ? `once at ${String(args.once)}`
            : `on ${String(args.spec)}${zone}`;
        return (
          `Scheduled "${String(args.title)}" ${when}, posting ` +
          `${WHERE[args.session]}. Nothing happens until it fires.`
        );
      },
    });

    await ctx.tools.register({
      name: 'list',
      parameters: p.object({}),
      execute: async () => {
        const entries = await ctx.schedule.list();
        if (entries.length === 0) return 'You have no schedules.';
        return entries.map(describe).join('\n');
      },
    });

    await ctx.tools.register({
      name: 'update',
      parameters: p.object(
        {
          id: p.string('The schedule to change, by the id it was created with'),
          title: p.string('A new title'),
          spec: p.string('A new five-field cron expression'),
          once: p.string('A new one instant to fire at, as an ISO date-time'),
          prompt: p.string('New text for the fire to carry'),
          notify: {
            type: 'string',
            enum: ['all', 'failures', 'none'],
            description: 'Which fires tell the user',
          },
          enabled: p.boolean('False to pause it, true to resume it'),
        },
        ['id'],
      ),
      execute: async (args) => {
        await ctx.schedule.set(String(args.id), {
          ...(args.title !== undefined && { title: String(args.title) }),
          ...(args.spec !== undefined && { spec: String(args.spec) }),
          ...(args.once !== undefined && { once: String(args.once) }),
          ...(args.prompt !== undefined && { prompt: String(args.prompt) }),
          ...(args.notify !== undefined && { notify: args.notify }),
          ...(args.enabled !== undefined && { enabled: Boolean(args.enabled) }),
        });
        return `Changed "${String(args.id)}". List the schedules to read it back.`;
      },
    });

    await ctx.tools.register({
      name: 'remove',
      parameters: p.object(
        { id: p.string('The schedule to delete, by the id it was created with') },
        ['id'],
      ),
      execute: async (args) => {
        await ctx.schedule.remove(String(args.id));
        return `Removed "${String(args.id)}". It fires no more.`;
      },
    });

    /** Every slot of the page hears that the record changed. */
    const changed = () => ctx.events.emit({ type: 'changed', data: null, durable: false });
    ctx.schedules.onChange(() => void changed());

    // The page's calls: each one reads or writes through the capability
    // and answers what the page draws.
    await ctx.call(async (name, body) => {
      const args = body && typeof body === 'object' ? body : {};
      switch (name) {
        case 'list': {
          const [schedules, apps, blocks] = await Promise.all([
            ctx.schedules.all(),
            ctx.apps.list(),
            ctx.extensions(),
          ]);
          return {
            schedules,
            apps,
            suggestions: blocks.flatMap((b) => suggestionsOf(b.app, b.data)),
          };
        }
        case 'history': {
          const schedules = await ctx.schedules.all();
          const rows = [];
          for (const s of schedules) {
            for (const run of await ctx.schedules.runs(s.id)) rows.push({ schedule: s.id, ...run });
          }
          return rows.sort((a, b) => (a.at < b.at ? 1 : -1));
        }
        case 'runs':
          return ctx.schedules.runs(String(args.id));
        case 'runNow':
          await ctx.schedules.runNow(String(args.id));
          return null;
        case 'stop':
          await ctx.schedules.stop(String(args.id));
          return null;
        case 'choices': {
          const app = String(args.app);
          const [models, projects] = await Promise.all([
            ctx.models.for(app),
            ctx.projects.list(app),
          ]);
          return { ...models, projects };
        }
        case 'create':
          await ctx.schedules.createFor(String(args.app), args.draft);
          await changed();
          return null;
        case 'set':
          await ctx.schedules.setFor(String(args.app), String(args.id), args.patch);
          await changed();
          return null;
        case 'remove':
          await ctx.schedules.removeFor(String(args.app), String(args.id));
          await changed();
          return null;
        default:
          throw new Error(`no such call: ${name}`);
      }
    });
  },
});
