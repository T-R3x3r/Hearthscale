import type {
  AgentOptions,
  ChatMessage,
  InferenceAsk,
  InferencePart,
  InstalledModel,
} from '@hearthscale/protocol';

export interface RespondContext {
  model: string;
  messages: ChatMessage[];
  installedModels: InstalledModel[];
  /** Present when the browser asked for an agent turn. */
  agent?: AgentOptions | undefined;
}

/**
 * A token to stream, a part state to publish, or a question to put to the
 * user — in emission order. An ask item pauses emission until the answer
 * arrives, then continues with the branch the answer picked.
 */
export type RespondItem =
  | string
  | { part: Omit<InferencePart, 'requestId'> }
  | {
      ask: Omit<InferenceAsk, 'requestId' | 'askId'>;
      onAllow: RespondItem[];
      onDeny: RespondItem[];
    };

/**
 * Produces the stream for one request. Returning an array keeps scripted
 * responses trivial to write in tests; the device paces the emission.
 */
export type Responder = (context: RespondContext) => RespondItem[] | Promise<RespondItem[]>;

const LOREM = [
  'Running locally on your own hardware, so nothing leaves the machine.',
  'The tokens you are reading were generated on the device you paired,',
  'relayed through the broker, and streamed straight into this browser.',
  'No port forwarding, no VPN, no inbound firewall rule.',
];

/**
 * Split text the way a real tokenizer's output *looks* when streamed — whole
 * words with their trailing space — so UI work against the harness sees
 * realistic chunk boundaries rather than one big blob.
 */
export function tokenize(text: string): string[] {
  return text.match(/\S+\s*/g) ?? [];
}

/** Default behaviour: echo the prompt back, then some filler. */
export function loremResponder(): Responder {
  return ({ messages }) => {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    const opening = lastUser ? `You said: "${lastUser.content.trim()}". ` : '';
    return tokenize(opening + LOREM.join(' '));
  };
}

/**
 * Always reply with the same text — the fixture most tests want. An agent
 * request additionally walks one scripted tool call through its states and
 * puts **both** kinds of question to the user — a `clarify` with suggested
 * answers and a `permission` gate — so every card the browser can render is
 * reachable without a real model. The two are deliberately different shapes:
 * they dock in different places, and a fixture that only covers one leaves the
 * other unexercised.
 */
export function scriptedResponder(reply: string): Responder {
  return ({ agent }) => {
    const tokens = tokenize(reply);
    if (!agent) return tokens;

    const call = (status: InferencePart['status']): RespondItem => ({
      part: { partId: 'fake-call-1', kind: 'tool', status, title: 'Reading notes.md' },
    });
    const write = (status: InferencePart['status']): RespondItem => ({
      part: { partId: 'fake-call-2', kind: 'tool', status, title: 'Writing groceries.txt' },
    });
    return [
      {
        part: {
          partId: 'fake-todo',
          kind: 'tool',
          status: 'completed',
          title: 'Updating the plan',
          detail: '- [x] read the notes\n- [ ] answer',
        },
      },
      call('pending'),
      call('running'),
      call('completed'),
      {
        ask: {
          kind: 'clarify',
          title: 'How should the list be ordered?',
          choices: 'By aisle\nBy how often you buy it\nKeep the order in the notes',
        },
        // A clarify is answered, not granted: both branches carry on, and the
        // browser's answer text is what would differ in a real turn.
        onAllow: [],
        onDeny: [],
      },
      {
        ask: {
          kind: 'permission',
          title: 'Write groceries.txt',
          detail: 'milk\noat flakes',
        },
        onAllow: [write('completed'), ...tokens],
        onDeny: [write('failed'), ...tokenize('The write was declined, so nothing was changed.')],
      },
    ];
  };
}
