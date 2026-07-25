import type { ChatMessage, InstalledModel } from "@hearthscale/protocol";

export interface RespondContext {
  model: string;
  messages: ChatMessage[];
  installedModels: InstalledModel[];
}

/**
 * Produces the token stream for one request. Returning an array keeps scripted
 * responses trivial to write in tests; the device paces the emission.
 */
export type Responder = (context: RespondContext) => string[] | Promise<string[]>;

const LOREM = [
  "Running locally on your own hardware, so nothing leaves the machine.",
  "The tokens you are reading were generated on the device you paired,",
  "relayed through the broker, and streamed straight into this browser.",
  "No port forwarding, no VPN, no inbound firewall rule.",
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
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    const opening = lastUser ? `You said: "${lastUser.content.trim()}". ` : "";
    return tokenize(opening + LOREM.join(" "));
  };
}

/** Always reply with the same text — the fixture most tests want. */
export function scriptedResponder(reply: string): Responder {
  return () => tokenize(reply);
}
