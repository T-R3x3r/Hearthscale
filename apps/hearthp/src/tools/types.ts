/**
 * The shape every core tool has: one definition the model sees, the two
 * facts the ladder decides on, the path it would touch, and its body.
 * Paths arrive as a root handle and a path inside it, and are resolved
 * against the session's roots at call time.
 */
import type {
  CallContext,
  Content,
  DecisionBy,
  PermissionLevel,
  PrincipalRef,
  SessionRoot,
  ToolDefinition,
  Usage,
} from '@hearthscale/contract';
import type { Outside } from '../session/roots.ts';

/** What one call runs with. */
export interface ToolRun {
  context: CallContext;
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
  /** Records model tokens the body spent, against the session's budget. */
  charge(usage: Usage): void;
  /** The text of a file through the reader an installed app claims for
   *  its extension; null when no reader claims it. */
  convert(extension: string, name: string, bytes: Buffer): Promise<string | null>;
  /** Keeps the previous version of a file under a memory root before it
   *  changes; nothing happens elsewhere. */
  keepPrevious(path: string): Promise<void>;
  /** The app the call runs for. */
  app: string;
  /** What let the call run: a body that pre-checks under a fence does so
   *  only when the fence itself is the decision. */
  decidedBy: DecisionBy;
  /** The level the call runs at. */
  level: PermissionLevel;
  /** The folder a shell command starts in. */
  cwd: string;
  /** Raises a `sandbox.violation` card for what a fenced run tripped over
   *  and answers whether the consented run may go ahead; at Auto and Full
   *  access the answer is a refusal with its reason. */
  violation(facts: {
    paths?: string[];
    hosts?: string[];
    notPreChecked?: true;
    stderr?: string;
  }): Promise<{ allowed: true } | { allowed: false; reason: string }>;
}

/** The path a call resolves to, with the root it lies in. */
export type Target = { root: SessionRoot; path: string };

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
  /** Where a deferred tool comes from: the app or connector id the card
   *  names. */
  source?: string;
  /** The durable allowance an "always" answer mints for a deferred tool,
   *  pinned to the tool as it was described. */
  capability?: { right: 'capability' | 'connector'; subject: string; pin: string };
  /** The providers a call runs through beyond the caller, named on its
   *  card. */
  chain?: PrincipalRef[];
  body(args: Record<string, unknown>, run: ToolRun): Promise<ToolOutput>;
}

/** What a body answers: content, with the provider's view that renders
 *  it where the tool declares one. */
export type ToolOutput = Content[] | { content: Content[]; view: { app: string; id: string } };

/** The bytes a text answer may carry: a tenth of the window, four
 *  characters to a token. */
export function outputCap(contextTokens: number): number {
  return Math.max(4_000, Math.floor(contextTokens * 0.1) * 4);
}

export const text = (value: string): Content[] => [{ kind: 'text', text: value }];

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
