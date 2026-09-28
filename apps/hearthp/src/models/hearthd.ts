/**
 * The Server adapter: a `hearthd` reached over its inference contract,
 * this device's own on loopback or a paired one over the iroh dialer's
 * proxy. Its catalogue is read once at connect and then kept current by
 * the engine's own event stream; each row of the catalogue becomes one
 * card per kind with the publisher the Server resolved for it, and a
 * `vision` row raises no card because it is the core's image describer.
 * Every connect starts with the contract's handshake: a Server of another
 * major serves nothing here and is not dialled again.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Entry } from '@napi-rs/keyring';
import { CONTRACT_VERSION, catalogLabels } from '@hearthscale/contract';
import type {
  CatalogModel,
  ControlEvent,
  HelloRequest,
  HelloResponse,
  ModelCard,
  ModelCatalog,
  ModelKind,
} from '@hearthscale/contract';
import { send, sseJson, type Endpoint } from './openai.ts';

/** How long a dropped event stream waits before it dials again. */
const RECONNECT_MS = 2_000;

/** The install's one inference token: the keychain where the OS has one,
 *  and an owner-only file on the headless shape that has no Secret
 *  Service to answer. */
export async function readInferenceToken(inferenceDataRoot: string): Promise<string> {
  if (process.platform === 'linux') {
    return (await readFile(join(inferenceDataRoot, 'token'), 'utf8')).trim();
  }
  const password = new Entry('hearthscale', 'inference-token').getPassword();
  if (!password) throw new Error('the inference engine has minted no token on this computer');
  return password;
}

/** The kind of card a catalogue role serves. */
function cardKind(role: CatalogModel['role']): ModelKind | null {
  switch (role) {
    case 'chat':
    case 'utility':
      return 'chat';
    case 'image':
      return 'image';
    case 'embedding':
      return 'embedding';
    case 'transcription':
      return 'transcription';
    case 'speech':
      return 'speech';
    case 'music':
      return 'music';
    default:
      return null;
  }
}

/** What one Server catalogue says: the cards, the row the engine names as
 *  its image describer, and the rows that read images and are on the
 *  machine, with the names they show under. */
interface TakenCatalog {
  cards: ModelCard[];
  visionModel: string | null;
  visionRows: Map<string, string>;
}

export function cardsOf(
  providerId: string,
  location: ModelCard['location'],
  catalog: ModelCatalog,
): TakenCatalog {
  const cards: ModelCard[] = [];
  const visionRows = new Map<string, string>();
  const labelOf = catalogLabels(catalog.models);
  for (const row of catalog.models) {
    const present = row.state !== 'absent' && row.state !== 'unavailable' && row.state !== 'failed';
    if (row.capabilities.vision && present) visionRows.set(row.id, labelOf(row));
    const kind = cardKind(row.role);
    if (!kind) continue;
    const id = `${providerId}/${row.id}`;
    cards.push({
      id,
      kind,
      provider: providerId,
      label: labelOf(row),
      ...(row.contextTokens !== null && { contextTokens: row.contextTokens }),
      ...(row.slots !== null && { slots: row.slots }),
      ...(row.params !== null && { params: row.params }),
      vision: row.capabilities.vision,
      tools: row.capabilities.tools,
      location,
      state: row.state === 'absent' ? 'absent' : present ? 'ready' : 'unavailable',
      identity: row.identity,
    });
  }
  return { cards, visionModel: catalog.visionModel, visionRows };
}

type ResidencyFrame = Extract<ControlEvent, { type: 'model/residency' }>;

/** A Server that speaks another major of the contract. */
export class ContractRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ContractRefused';
  }
}

/** `POST /hello`: throws `ContractRefused` when the Server calls this
 *  computer outdated or states another major. The refusal is worded
 *  here: the Server's own sentence always tells the requester to update,
 *  also when the Server is the older side. */
export async function hello(endpoint: Endpoint): Promise<void> {
  const request: HelloRequest = { contractVersion: CONTRACT_VERSION };
  const res = await send(endpoint, '/hello', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(request),
  });
  if (!res.ok) throw new Error(`the engine answered HTTP ${res.status}`);
  const answer = (await res.json()) as HelloResponse;
  const major = (version: string) => version.split('.')[0];
  if (answer.outdated || major(answer.contractVersion) !== major(CONTRACT_VERSION)) {
    throw new ContractRefused(
      `The Server speaks contract ${answer.contractVersion} and this computer speaks ${CONTRACT_VERSION}. Update the older of the two.`,
    );
  }
}

/** This Server's iroh endpoint id, read from its own control route. */
export async function endpointIdOf(endpoint: Endpoint): Promise<string | null> {
  const res = await send(endpoint, '/control/endpoint').catch(() => null);
  if (!res?.ok) return null;
  const body = (await res.json().catch(() => null)) as { endpointId?: string } | null;
  return body?.endpointId ?? null;
}

/** One Server's catalogue, kept current by the engine's event stream for
 *  as long as the daemon runs. */
export class EngineLink {
  private events: AbortController | null = null;
  /** Each row's state as the last residency frame said. */
  private readonly states = new Map<string, string>();
  private stream: ReadableStream<Uint8Array> | null = null;
  private timer: NodeJS.Timeout | undefined;
  private waking: (() => void) | null = null;
  private closed = false;

  constructor(
    private readonly endpoint: Endpoint,
    private readonly on: {
      onCatalog: (catalog: ModelCatalog) => void;
      onLost: (message: string) => void;
      /** The Server refused this computer's contract; the link has ended. */
      onRefused: (message: string) => void;
      onResidency: (frame: ResidencyFrame) => void;
    },
  ) {}

  /** One connect at boot, so the first catalogue read reports a real
   *  state, then the subscription that keeps it current. */
  async start(): Promise<void> {
    try {
      await this.connect();
    } catch (e) {
      if (this.refused(e)) return;
      this.on.onLost(e instanceof Error ? e.message : String(e));
    }
    void this.pump();
  }

  /** Ends the link on a refused contract, which no retry changes. */
  private refused(e: unknown): boolean {
    if (!(e instanceof ContractRefused)) return false;
    this.close();
    this.on.onRefused(e.message);
    return true;
  }

  /** Ends the subscription: the open stream is aborted and the reconnect
   *  wait is released, so nothing holds the process open. */
  close(): void {
    this.closed = true;
    this.events?.abort();
    clearTimeout(this.timer);
    this.waking?.();
  }

  /** Greets the Server, opens the event stream, then reads the catalogue:
   *  a document fetched after the stream is live cannot miss a change the
   *  stream announced. */
  private async connect(): Promise<void> {
    await hello(this.endpoint);
    const controller = new AbortController();
    this.events = controller;
    const res = await send(this.endpoint, '/control/events', { signal: controller.signal });
    if (!res.ok || !res.body) throw new Error(`the engine answered HTTP ${res.status}`);
    this.stream = res.body;
    const catalog = await this.refresh();
    for (const row of catalog.models) {
      this.states.set(row.id, row.state);
      this.on.onResidency({
        type: 'model/residency',
        modelId: row.id,
        state: row.state,
        ...(row.load !== undefined && { load: row.load }),
      });
    }
  }

  /** Consumes the stream, dialling again after a short wait when it ends;
   *  a catalogue read on every connect makes a missed frame harmless. */
  private async pump(): Promise<void> {
    for (;;) {
      let lost = 'the inference engine is not reachable';
      try {
        if (!this.stream) await this.connect();
        const stream = this.stream;
        this.stream = null;
        if (stream) {
          for await (const frame of sseJson(stream)) this.notice(frame as ControlEvent);
        }
      } catch (e) {
        this.stream = null;
        if (this.refused(e)) return;
        lost = e instanceof Error ? e.message : String(e);
      }
      if (this.closed) return;
      this.on.onLost(lost);
      await new Promise<void>((resolve) => {
        this.waking = resolve;
        this.timer = setTimeout(resolve, RECONNECT_MS);
        this.timer.unref();
      });
      if (this.closed) return;
    }
  }

  private notice(event: ControlEvent): void {
    if (event.type === 'catalog/changed') {
      void this.refresh().catch(() => {});
      return;
    }
    if (event.type !== 'model/residency') return;
    this.on.onResidency(event);
    // A residency change moves the row's state and, on a load, the window
    // the engine allocated; download and load progress move neither.
    const moved = this.states.get(event.modelId) !== event.state;
    this.states.set(event.modelId, event.state);
    if (moved && event.state !== 'downloading') void this.refresh().catch(() => {});
  }

  private async refresh(): Promise<ModelCatalog> {
    const res = await send(this.endpoint, '/control/models');
    if (!res.ok) throw new Error(`the engine answered HTTP ${res.status}`);
    const catalog = (await res.json()) as ModelCatalog;
    this.on.onCatalog(catalog);
    return catalog;
  }
}
