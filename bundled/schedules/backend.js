'use strict';
/**
 * The schedules plugin's backend (§7.9, §7.11): the authoring surface for
 * a timer the core keeps. Every tool body is one `ctx.schedule.*` call
 * plus the sentence the model reads back — the core resolves the subject
 * from the running call, so a trigger created here belongs to the app
 * whose turn called the tool, fires in that app's agent, and is listed
 * and revoked under that app's name.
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
  if (entry.declared) notes.push('declared in the app manifest, so it cannot be changed here');
  if (entry.nextRunAt) notes.push(`next fires ${entry.nextRunAt}`);
  if (entry.lastFiredAt) notes.push(`last fired ${entry.lastFiredAt}`);
  return `${entry.id} "${entry.title}" — ${notes.join(', ')}\n  ${entry.prompt}`;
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
  },
});
