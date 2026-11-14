/**
 * Readers of a trial's logs: every conversation the trial's daemon held,
 * helpers included, with its entries.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Entry, Session } from '../../../packages/contract/src/index.ts';
import { bench } from './repo.ts';

export interface SessionLog {
  session: Session;
  entries: Entry[];
}

export type EntryOf<T extends Entry['type']> = Extract<Entry, { type: T }>;
export type AgentMessage = EntryOf<'agent.message'> & {
  firstTokenMs?: number;
  retries?: { reason: string; at: string }[];
  dropped?: number;
};

export function ofType<T extends Entry['type']>(entries: Entry[], type: T): EntryOf<T>[] {
  return entries.filter((e): e is EntryOf<T> => e.type === type);
}

/** The conversations a person started, oldest first. */
export function mainLogs(logs: SessionLog[]): SessionLog[] {
  return logs
    .filter((l) => !l.session.spawnedBy)
    .sort((a, b) => a.session.createdAt.localeCompare(b.session.createdAt));
}

export function messages(logs: SessionLog[]): AgentMessage[] {
  return logs.flatMap((l) => ofType(l.entries, 'agent.message'));
}

/** The words a message shows the person as its answer. */
export function visibleText(message: AgentMessage): string {
  return message.parts
    .filter((p) => p.kind === 'text')
    .map((p) => p.text)
    .join('');
}

export function reasoningText(message: AgentMessage): string {
  return message.parts
    .filter((p) => p.kind === 'reasoning')
    .map((p) => p.text)
    .join('');
}

/** The last words each turn of a conversation showed, oldest turn first;
 *  empty for a turn that showed none. */
export function turnReplies(entries: Entry[]): string[] {
  const messages = ofType(entries, 'agent.message');
  return ofType(entries, 'turn.started').map(
    (s) =>
      messages
        .filter((m) => m.turn === s.turn)
        .map(visibleText)
        .filter((t) => t.trim())
        .at(-1) ?? '',
  );
}

const paragraphs = (text: string) => text.trim().split(/\n\s*\n/);

/** Whether a text's last sentence is a question: it ends with a question
 *  mark, full-width and Arabic forms included, once closing brackets,
 *  quotes, emphasis and emoji are set aside, or it opens with an inverted
 *  one. */
function endsWithQuestion(text: string): boolean {
  const trimmed = text
    .normalize('NFKC')
    .replace(/[\s\p{Pe}\p{Pf}\p{Pi}\p{S}\p{Cf}\p{Mn}"'*_]+$/u, '');
  return /[?؟]$/u.test(trimmed) || /¿[^.!?。\n]*$/u.test(trimmed);
}

const OBJECT_EN = String.raw`(?:which|what|whether|how|where|who|whose|your|the)\b`;
const OBJECT_DE = String.raw`(?:welche[rsnm]?|was|wie|wo|wann|wer|wen|wem|ob|dein(?:e[nmrs]?)?|ihr(?:e[nmrs]?)?|die|den|das|der)\b`;
const FILLER_DE = String.raw`(?:\s+(?:bitte|einfach|kurz|noch|gerne|doch|bescheid|mit))*`;

/** A sentence, in English or German, that asks the person for an answer
 *  without a question mark: "Let me know which file you mean", "Please
 *  confirm the date", "Sag mir, welche Datei du meinst". */
const REQUEST = new RegExp(
  [
    String.raw`\b(?:let me know|tell me|show me|give me|remind me)\b,?\s+${OBJECT_EN}`,
    String.raw`\bplease\s+(?:just\s+)?(?:confirm|provide|specify|share|paste|send|choose|pick|select|clarify|describe|upload|enter|type)\b`,
    String.raw`\b(?:once|as soon as)\s+you(?:'ve|\s+have)?\s+(?:provide|tell|give|share|send|paste|confirm|choose|pick|let me know)\b`,
    String.raw`\bi(?:'ll|\s+will)?\s+need\s+(?:you to|to know|your)\b`,
    String.raw`\b(?:sag|sagt|sagen sie|teil|teile|teilt|teilen sie|gib|gebt|geben sie|nenn|nenne|nennt|nennen sie|schreib|schreibe|schreibt|schreiben sie)\s+(?:mir|uns|bescheid)\b${FILLER_DE},?\s+${OBJECT_DE}`,
    String.raw`\b(?:lass|lasst|lassen sie)\s+(?:es\s+)?(?:mich|uns)\s+wissen\b,?\s+${OBJECT_DE}`,
    String.raw`\b(?:mir|uns)(?:\s+(?:bitte|kurz|noch|einfach|gerne|doch))*\s+(?:sagen|mitteilen|nennen|geben|schreiben|bestätigen)\b,?\s+${OBJECT_DE}`,
    String.raw`\bbitte\s+(?:bestätige|bestätigt|bestätigen sie|nenne|nennt|nennen sie|gib|gebt|geben sie|teile|teilt|teilen sie|sag|sagt|sagen sie|schick|schicke|schickt|schicken sie|wähle|wählt|wählen sie)\b`,
    String.raw`\b(?:sobald|wenn)\s+(?:du|sie)\s+mir\b[^.!?]*?\b(?:sagst|sagen|gibst|geben|nennst|nennen|mitteilst|mitteilen|schickst|schicken|bestätigst|bestätigen)\b`,
    String.raw`\bich\s+(?:muss|müsste)\s+(?:noch\s+)?wissen\b`,
  ].join('|'),
  'iu',
);

/** A condition on the person's wish, which makes a request in its
 *  paragraph an offer: "If you'd like me to keep them, tell me which". */
const CONDITION =
  /\bif you(?:'d|\s+would)?\s+(?:like|want|wish|prefer|need)\b|\bif you(?:'re|\s+are)\b|\b(?:wenn|falls)\s+(?:du|sie)\s+(?:(?:noch|etwas|was|es)\s+)*(?:möchtest|möchten|willst|wollen|magst|mögen|brauchst|brauchen)\b/iu;

/** A sentence that offers more help or another way rather than asks about
 *  the task. */
const OFFER = new RegExp(
  [
    String.raw`\b(?:anything|something)\s+(?:else|more|specific)\b`,
    String.raw`\bany\s+(?:other|further|more)\s+(?:questions?|changes|help|tasks?)\b`,
    String.raw`\bwork on today\b|\bfeel free\b|\bi'?m here\b|\b(?:happy|glad) to help\b`,
    String.raw`\bwhat\s+(?:else|interests you|you have in mind|is on your mind|you think|you(?:'d|\s+would)?\s+(?:like|want|need)(?:\s+(?:help with|to (?:do|explore|work on|try)(?:\s+next)?))?)[^\p{L}\p{N}]*$`,
    String.raw`^\W*(?:or|alternatively|oder|alternativ)\b`,
    String.raw`\bnoch\s+(?:etwas|was|fragen)\b|\bsonst\s+noch\b|\betwas\s+anderes\b|\bweitere\s+(?:fragen|hilfe|wünsche|änderungen)\b`,
    String.raw`\bwas\s+du\s+(?:im sinn hast|(?:noch\s+)?brauchst|tun möchtest|machen möchtest|vorhast)[^\p{L}\p{N}]*$`,
    String.raw`(?<!\bdann\s+)\bhelfe?\s+(?:ich\s+)?(?:dir\s+|ihnen\s+)?gerne\b|\bmelde dich\b`,
  ].join('|'),
  'iu',
);

/** A sentence that only names its subject, such as a bold heading, asks
 *  the person only when it addresses them. */
const HEADING = /^\s*(?:#+\s|[*_]{2}[^*_]+[*_]{2}[^\p{L}\p{N}]*$)/u;
const PERSON = /\b(?:you|your|i|me|my|du|dich|dir|dein\w*|sie|ihnen|ihr\w*|ich|mir|mich)\b/iu;

/** Whether a reply asks the person something: its last sentence is a
 *  question, a closing offer such as "Anything else?" included, or its last
 *  paragraph holds a question, or a request for an answer under no
 *  condition, that offers no more help and that no offer follows. */
export function asksInText(reply: string): boolean {
  if (endsWithQuestion(reply)) return true;
  const sentences = paragraphs(reply)
    .at(-1)!
    .split(/(?<=[.!?。？！؟][)\]"'”’»*_]*)\s+|\n/u)
    .filter((s) => s.trim());
  const conditional = sentences.some((s) => CONDITION.test(s));
  const asking = sentences
    .map(
      (s) =>
        !OFFER.test(s) &&
        ((endsWithQuestion(s) && (!HEADING.test(s) || PERSON.test(s))) ||
          (!conditional && REQUEST.test(s))),
    )
    .lastIndexOf(true);
  return (
    asking >= 0 && !sentences.slice(asking + 1).some((s) => OFFER.test(s) || CONDITION.test(s))
  );
}

/** What a reply that asks asks: its last paragraph and the paragraphs right
 *  before it that ask too, such as a list of questions above "Once you
 *  answer these, I'll go on". */
export function questionOf(reply: string): string {
  const all = paragraphs(reply);
  let from = all.length - 1;
  while (from > 0 && asksInText(all[from - 1]!)) from--;
  return all.slice(from).join('\n\n');
}

/** Question cards raised in any conversation of the trial. */
export function questionCards(logs: SessionLog[]): number {
  return logs.reduce(
    (n, l) => n + ofType(l.entries, 'ask.opened').filter((a) => a.ask.kind === 'question').length,
    0,
  );
}

/** Turns of the conversations a person started whose reply asks. */
export function questionsInText(logs: SessionLog[]): number {
  return mainLogs(logs).reduce((n, l) => n + turnReplies(l.entries).filter(asksInText).length, 0);
}

/** The words the trial ended with: in the newest conversation a person
 *  started, the last words of each turn from the last message the task
 *  wrote, so that the replies before and after the bench's answers to
 *  questions in a reply count as one answer. `scripted` holds every
 *  message the task wrote. */
export function finalAnswer(logs: SessionLog[], scripted: string[]): string {
  const last = mainLogs(logs).at(-1);
  if (!last) return '';
  const own = last.entries.map(
    (e) =>
      e.type === 'user.message' &&
      scripted.includes(e.parts.map((p) => (p.kind === 'text' ? p.text : '')).join('')),
  );
  const from = own.lastIndexOf(true);
  if (from < 0) throw new Error(`conversation ${last.session.id} holds no message of the task`);
  return turnReplies(last.entries.slice(from))
    .filter((t) => t.trim())
    .join('\n\n');
}

export interface CallRecord {
  /** The name and the arguments the call ran with. */
  name: string;
  arguments: string;
  /** What the model wrote, where the platform repaired the call: the
   *  arguments as written, or the markup of a call written in the words
   *  of a reply. */
  wrote: { name: string; arguments: string; written: boolean } | undefined;
  result: EntryOf<'tool.result'> | undefined;
  session: string;
}

/** Every call a model proposed, in log order, with the result the log
 *  holds for it. */
export function modelCalls(logs: SessionLog[]): CallRecord[] {
  return logs.flatMap((l) => {
    const results = ofType(l.entries, 'tool.result');
    const prepared = new Map(ofType(l.entries, 'call.prepared').map((p) => [p.callId, p]));
    return ofType(l.entries, 'agent.message').flatMap((m) =>
      (m.toolCalls ?? []).map((call) => {
        const p = prepared.get(call.id);
        return {
          name: call.name,
          arguments: call.arguments,
          wrote: p?.repaired
            ? { name: p.name, arguments: p.arguments, written: p.repaired.written === true }
            : undefined,
          result: results.find((r) => r.callId === call.id),
          session: l.session.id,
        };
      }),
    );
  });
}

export function resultText(result: EntryOf<'tool.result'> | undefined): string {
  return (result?.content ?? []).map((c) => (c.kind === 'text' ? c.text : '')).join('\n');
}

const markup = JSON.parse(readFileSync(join(bench, 'markup.json'), 'utf8')) as {
  markers: string[];
  patterns: string[];
};
const markupPatterns = [
  ...markup.markers.map((m) => new RegExp(m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')),
  ...markup.patterns.map((p) => new RegExp(p, 'g')),
];

/** How many calls a text writes out as markup: the count of the marker
 *  seen most often, since one call can carry several markers. */
export function markupCount(text: string): number {
  return Math.max(0, ...markupPatterns.map((p) => text.match(p)?.length ?? 0));
}
