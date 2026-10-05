/**
 * The shape every core tool has: one definition the model sees, the two
 * facts the ladder decides on, the path it would touch, and its body.
 * Paths arrive as a root handle and a path inside it, and are resolved
 * against the session's roots at call time.
 */
import type {
  CallContext,
  CallLabel,
  Content,
  DecisionBy,
  PermissionLevel,
  PrincipalRef,
  SessionRoot,
  Structured,
  ToolDefinition,
  Usage,
} from '@hearthscale/contract';
import type { ElicitAnswer, ElicitForm } from '../connectors/server.ts';
import type { Outside } from '../session/roots.ts';

/** What one call runs with. */
export interface ToolRun {
  context: CallContext & { call: string };
  roots: SessionRoot[];
  signal: AbortSignal;
  /** The window one request gets; output caps scale to it. */
  contextTokens: number;
  /** The deny-read set: folders no tool reads or walks. */
  denyRead: string[];
  onUpdate?: (text: string) => void;
  /** Keeps a capture the answer could not carry whole. */
  spill(bytes: Uint8Array, name: string, mediaType: string): Promise<Content>;
  /** The bytes of an asset the session holds a reference to; null for one
   *  it does not. */
  readAsset(id: string): Promise<{ bytes: Buffer; mediaType: string; name?: string } | null>;
  /** Whether the session has read a path since it started. */
  hasRead(path: string): boolean;
  markRead(path: string): void;
  /** Records a path the call changed. */
  wrote(path: string): void;
  /** Records model tokens the body spent, against the turn's budget. */
  charge(usage: Usage): void;
  /** The text of a file through the reader an installed app claims for
   *  its extension; null when no reader claims it. */
  convert(extension: string, name: string, bytes: Buffer): Promise<string | null>;
  /** Keeps the previous version of a file under a memory root before it
   *  changes; nothing happens elsewhere. */
  keepPrevious(path: string): Promise<void>;
  /** The app the call runs for. */
  app: string;
  /** The level of the call's app as it is now. */
  level(): PermissionLevel;
  /** The folder a shell command starts in. */
  cwd: string;
  /** The path of the opened file the calling view shows. */
  openedPath?: string;
  /** Asks the person a question on a card and waits for the answer: the
   *  chosen choice, their own words, or why nobody answered. */
  question(input: { question: string; choices: string[] }): Promise<QuestionAnswer>;
  /** Shows a form an MCP server asks the person to fill on an
   *  `elicitation` card, and answers as MCP does: the values sent, a
   *  decline, or a cancel when nobody answered. */
  elicit(form: ElicitForm): Promise<ElicitAnswer>;
  /** Decides what a fenced command that ended was kept from: at
   *  Supervised a `sandbox.violation` card asks, at Auto the reviewer
   *  decides, at Full access it is allowed, and the floor refuses a path
   *  in the deny-read set. Answers whether the later commands of the
   *  conversation get it, who allowed it, and whether a lasting grant
   *  gives it to the app's later conversations too. */
  violation(facts: {
    command: string;
    paths?: string[];
    hosts?: string[];
    stderr?: string;
  }): Promise<
    { allowed: true; decidedBy: DecisionBy; lasting: boolean } | { allowed: false; reason: string }
  >;
}

/** How a question was answered: with a choice, with the person's own
 *  words, or not at all, because they closed it, the turn stopped, or no
 *  person is there to answer. */
type QuestionAnswer =
  { choice: string } | { text: string } | { unanswered: 'declined' | 'stopped' | 'nobody' };

/** The path a call resolves to, with the root it lies in. */
type Target = { root: SessionRoot; path: string };

export interface CoreTool {
  definition: ToolDefinition;
  /** The words a card names the tool by: its manifest title, or the
   *  core's own words for a core tool. */
  title: string;
  mutating: boolean;
  outbound: boolean;
  /** The absolute path the call would touch, a path outside every root,
   *  or the refusal in words; null for a tool that touches no path. */
  target(args: Record<string, unknown>, roots: SessionRoot[]): Target | Outside | string | null;
  /** The executor instance a call binds to before dispatch, for a tool
   *  whose body runs in an app's host; absent for a core tool, which the
   *  daemon itself executes. */
  executor?(): Promise<string>;
  /** For a tool a manifest or a connector declares: its input is checked
   *  against `definition.parameters` before the ladder, and its answer's
   *  structured object against `output` after the body. A core tool
   *  checks its own arguments. */
  declared?: { output?: Record<string, unknown> };
  /** Where a tool of another app or a connector comes from: the app or
   *  connector id, and the name the card shows. */
  source?: string;
  sourceName?: string;
  /** How the transcript shows a call, for a tool an app or a connector
   *  declares. */
  label?: CallLabel;
  /** The durable allowance an "always" answer mints for a deferred tool,
   *  pinned to the tool as it was described. */
  capability?: { right: 'capability' | 'connector'; subject: string; pin: string };
  /** The providers a call runs through beyond the caller, named on its
   *  card. */
  chain?: PrincipalRef[];
  body(args: Record<string, unknown>, run: ToolRun): Promise<ToolOutput>;
}

/** What a body answers: content, or content with its structured object,
 *  the values for the view that never reach a model, and the provider's
 *  view that renders it where the tool declares one. */
type ToolOutput =
  | Content[]
  | {
      content: Content[];
      structured?: Structured;
      meta?: Record<string, unknown>;
      view?: { app: string; id: string };
    };

/** The bytes a text answer may carry: a tenth of the window, four
 *  characters to a token. */
export function outputCap(contextTokens: number): number {
  return Math.max(4_000, Math.floor(contextTokens * 0.1) * 4);
}

export const text = (value: string): Content[] => [{ kind: 'text', text: value }];

/** A body's failure that still carries content for the model. */
export class ToolFailure extends Error {
  constructor(readonly content: Content[]) {
    super(content.map((c) => (c.kind === 'text' ? c.text : '')).join('\n'));
    this.name = 'ToolFailure';
  }
}

/** A string argument, or the refusal. */
export function stringArg(args: Record<string, unknown>, name: string, required = true): string {
  const value = args[name];
  if (value === undefined || value === null) {
    if (required) throw new Error(`"${name}" is required`);
    return '';
  }
  if (typeof value !== 'string') throw new Error(`"${name}" must be a string`);
  return value;
}

/** A number argument, or undefined; a string that reads as a number is
 *  taken as one, because small models quote numbers. */
export function numberArg(args: Record<string, unknown>, name: string): number | undefined {
  const value = args[name];
  if (value === undefined || value === null || value === '') return undefined;
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) throw new Error(`"${name}" must be a number`);
  return parsed;
}
