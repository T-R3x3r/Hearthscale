/**
 * A trial's logs as one readable Markdown file: the messages, each call
 * with its arguments, and each result cut to 2,000 characters.
 */
import type { Entry } from '../../../packages/contract/src/index.ts';
import { mainLogs, reasoningText, resultText, visibleText, type SessionLog } from './log.ts';

const CUT = 2_000;

const cut = (text: string) =>
  text.length > CUT ? `${text.slice(0, CUT)}\n… (${text.length - CUT} more characters)` : text;

/** A fenced block that no backtick run inside the text closes. */
function block(text: string, lang = ''): string {
  const longest = Math.max(2, ...[...text.matchAll(/`+/g)].map((m) => m[0].length));
  const fence = '`'.repeat(longest + 1);
  return `${fence}${lang}\n${text}\n${fence}`;
}

const quote = (text: string) =>
  text
    .split('\n')
    .map((l) => `> ${l}`)
    .join('\n');

function entryText(e: Entry, started: number): string | null {
  const t = `+${((Date.parse(e.at) - started) / 1000).toFixed(1)} s`;
  switch (e.type) {
    case 'user.message':
      return `### Person (${t})\n\n${e.parts.map((p) => (p.kind === 'text' ? p.text : `[${p.kind}]`)).join('\n')}`;
    case 'turn.started':
      return `*Turn started on ${e.model} (${t})*`;
    case 'agent.message': {
      const out = [
        `### Agent (${t}, ${e.stop}${e.usage ? `, ${e.usage.input} in / ${e.usage.output} out` : ''})`,
      ];
      const reasoning = reasoningText(e);
      if (reasoning.trim()) out.push(`Reasoning:\n\n${quote(cut(reasoning))}`);
      const text = visibleText(e);
      if (text.trim()) out.push(text);
      for (const call of e.toolCalls ?? []) {
        let args = call.arguments;
        try {
          args = JSON.stringify(JSON.parse(args), null, 2);
        } catch {
          // Shown as the model wrote it.
        }
        out.push(`Call \`${call.name}\` (${call.id}):\n\n${block(cut(args), 'json')}`);
      }
      if (e.error) out.push(`Error: ${e.error}`);
      return out.join('\n\n');
    }
    case 'tool.result':
      return `Result of ${e.callId} (${e.outcome}${e.isError ? ', error' : ''}, ${t}):\n\n${block(cut(resultText(e)))}`;
    case 'ask.opened':
      return `**Card (${e.ask.kind}):** ${e.ask.facts.question ?? e.ask.facts.title ?? e.ask.facts.path ?? ''}${
        e.ask.options.length ? ` [${e.ask.options.map((o) => o.label).join(' | ')}]` : ''
      }`;
    case 'ask.closed':
      return `**Answer:** ${e.text ?? e.option ?? e.outcome}`;
    case 'process.ended':
      return `*Command ${e.process} ended: ${e.outcome}${e.code === undefined ? '' : ` ${e.code}`}*`;
    case 'compaction.cleared':
    case 'compaction.folded':
    case 'compaction.failed':
    case 'budget.reached':
      return `*${e.type} (${t})*`;
    case 'turn.finished':
      return `*Turn finished: ${e.stopReason} (${t})*`;
    default:
      return null;
  }
}

export function renderTranscript(title: string, logs: SessionLog[]): string {
  const main = mainLogs(logs);
  const helpers = logs.filter((l) => l.session.spawnedBy);
  const out = [`# ${title}`];
  for (const log of [...main, ...helpers]) {
    const started = Date.parse(log.entries[0]?.at ?? log.session.createdAt);
    out.push(
      `## ${log.session.spawnedBy ? 'Helper' : 'Conversation'} ${log.session.id}${log.session.title ? `: ${log.session.title}` : ''}`,
    );
    for (const e of log.entries) {
      const text = entryText(e, started);
      if (text) out.push(text);
    }
  }
  return `${out.join('\n\n')}\n`;
}
