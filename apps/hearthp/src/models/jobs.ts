/**
 * Jobs: one request of a non-chat kind on a card, from submission to a
 * result of assets. A picture, music, speech and a transcription run as
 * Server render jobs, followed until they end, with the share done on the
 * way, and cancelled on the host when the caller cancels; an embedding
 * runs over its synchronous route, a job that completes in one step.
 * Every move of a job is a `job.progress` frame; the result assets belong
 * to the session the job ran for, or else to the app, and also to the app
 * that submitted the job when the session is another app's.
 */
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type {
  AssetOwner,
  Job,
  JobInput,
  JobInputs,
  JobKind,
  ModelCard,
  PlatformEvent,
  RenderAccepted,
  RenderKind,
  RenderRequest,
  RenderState,
} from '@hearthscale/contract';
import type { AssetStore } from '../session/assets.ts';
import { ModelError, refusalOf, send, type Endpoint } from './openai.ts';
import type { ModelRegistry } from './registry.ts';

/** How often a render job is asked where it stands. */
const RENDER_POLL_MS = 1_000;

/** What each kind of render answers, and the name its asset keeps. */
const OUTPUTS: Record<RenderKind, { mediaType: string; name: string }> = {
  image: { mediaType: 'image/png', name: 'image.png' },
  music: { mediaType: 'audio/wav', name: 'music.wav' },
  speech: { mediaType: 'audio/wav', name: 'speech.wav' },
  transcription: { mediaType: 'text/plain', name: 'transcript.txt' },
};

/** How many ended jobs stay readable. */
const KEPT_JOBS = 200;

interface JobsOptions {
  models: ModelRegistry;
  assets: AssetStore;
  /** The app a session belongs to. */
  appOf(session: string): string | undefined;
  emit(event: PlatformEvent): void;
}

interface Held {
  job: Job;
  controller: AbortController;
  /** Settles with the job once it has ended. */
  ended: Promise<Job>;
  settle: (job: Job) => void;
}

export class Jobs {
  private readonly held = new Map<string, Held>();

  constructor(private readonly options: JobsOptions) {}

  get(id: string): Job | null {
    return this.held.get(id)?.job ?? null;
  }

  /** Submits one job on a card and answers it queued; the work runs on. */
  submit(
    kind: JobKind,
    input: JobInput,
    card: ModelCard,
    owner: { app: string; session?: string; callId?: string },
  ): Job {
    const id = randomBytes(8).toString('hex');
    const job: Job = {
      id,
      kind,
      app: owner.app,
      ...(owner.session && { session: owner.session }),
      ...(owner.callId && { callId: owner.callId }),
      card: card.id,
      status: 'queued',
      submittedAt: new Date().toISOString(),
    };
    let settle!: (job: Job) => void;
    const ended = new Promise<Job>((resolve) => {
      settle = resolve;
    });
    const held: Held = { job, controller: new AbortController(), ended, settle };
    this.held.set(id, held);
    this.trim();
    this.moved(held);
    const queued = structuredClone(job);
    void this.run(held, input, card);
    return queued;
  }

  /** The job once it has ended, whichever way. */
  wait(id: string): Promise<Job> {
    const held = this.held.get(id);
    if (!held) throw new Error(`no job ${id}`);
    return held.ended;
  }

  /** What the store knows about a result asset. */
  assetOf(id: string): { mediaType: string; name?: string } | null {
    const asset = this.options.assets.get(id);
    if (!asset) return null;
    const name = asset.references.find((r) => r.name)?.name;
    return { mediaType: asset.mediaType, ...(name && { name }) };
  }

  cancel(id: string): Job | null {
    const held = this.held.get(id);
    if (!held) return null;
    if (held.job.status === 'queued' || held.job.status === 'running') held.controller.abort();
    return held.job;
  }

  private moved(held: Held): void {
    this.options.emit({ type: 'job.progress', job: structuredClone(held.job) });
  }

  private end(held: Held, patch: Partial<Job>): void {
    Object.assign(held.job, patch, { finishedAt: new Date().toISOString() });
    delete held.job.progress;
    this.moved(held);
    held.settle(structuredClone(held.job));
  }

  private trim(): void {
    const ended = [...this.held.entries()].filter(
      ([, h]) => h.job.status !== 'queued' && h.job.status !== 'running',
    );
    for (const [id] of ended.slice(0, Math.max(0, ended.length - KEPT_JOBS))) this.held.delete(id);
  }

  private async run(held: Held, input: JobInput, card: ModelCard): Promise<void> {
    const endpoint = this.options.models.endpointOf(card.provider);
    const model = card.id.slice(card.provider.length + 1);
    const { session, app } = held.job;
    const owner: AssetOwner = session ? { kind: 'session', id: session } : { kind: 'app', id: app };
    const alsoApp = session !== undefined && this.options.appOf(session) !== app;
    const signal = held.controller.signal;
    try {
      if (!endpoint) throw new Error(`no provider "${card.provider}" answers on this computer`);
      held.job.status = 'running';
      this.moved(held);
      const kind = held.job.kind;
      const output =
        kind === 'embedding'
          ? await embed(endpoint, model, input as JobInputs['embedding'], signal)
          : {
              ...OUTPUTS[kind],
              bytes: await this.render(
                held,
                endpoint,
                await this.request(kind, model, input),
                signal,
              ),
            };
      const publish = (to: AssetOwner) =>
        this.options.assets.publish(output.bytes, output.mediaType, to, output.name);
      const asset = await publish(owner);
      if (alsoApp) await publish({ kind: 'app', id: app });
      this.end(held, { status: 'completed', result: [asset.id] });
    } catch (e) {
      if (signal.aborted) {
        this.end(held, { status: 'cancelled' });
        return;
      }
      this.end(held, { status: 'failed', error: e instanceof Error ? e.message : String(e) });
    }
  }

  /** A render request of a kind; a transcription carries the bytes of
   *  its WAV asset. */
  private async request(kind: RenderKind, model: string, input: JobInput): Promise<RenderRequest> {
    switch (kind) {
      case 'image': {
        const { prompt, size } = input as JobInputs['image'];
        return { kind, model, input: { prompt, ...(size && { size }) } };
      }
      case 'music': {
        const { prompt, seconds, lyrics } = input as JobInputs['music'];
        return { kind, model, input: { prompt, seconds, ...(lyrics && { lyrics }) } };
      }
      case 'speech': {
        const { text, voice } = input as JobInputs['speech'];
        return { kind, model, input: { text, ...(voice && { voice }) } };
      }
      case 'transcription': {
        const { audio, language } = input as JobInputs['transcription'];
        const { assets } = this.options;
        if (!assets.get(audio)) throw new Error(`no asset ${audio}`);
        const bytes = await readFile(assets.path(audio));
        return {
          kind,
          model,
          input: { audio: bytes.toString('base64'), ...(language && { language }) },
        };
      }
    }
  }

  /** One media job: the Server answers a job at once and runs it from its
   *  queue; the job is followed until it ends and its output read once. */
  private async render(
    held: Held,
    endpoint: Endpoint,
    request: RenderRequest,
    signal: AbortSignal,
  ): Promise<Uint8Array> {
    const submitted = await send(endpoint, '/control/renders', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request),
      signal,
    });
    if (!submitted.ok) throw await refusalOf(submitted, endpoint.provider);
    const { jobId } = (await submitted.json()) as RenderAccepted;
    const cancel = () => {
      void send(endpoint, `/control/renders/${jobId}/cancel`, { method: 'POST' }).catch(() => {});
    };
    signal.addEventListener('abort', cancel, { once: true });
    try {
      for (;;) {
        const res = await send(endpoint, `/control/renders/${jobId}`, { signal });
        if (!res.ok) throw await refusalOf(res, endpoint.provider);
        const state = (await res.json()) as RenderState;
        if (state.state === 'done') {
          const output = await send(endpoint, `/control/renders/${jobId}/output`, { signal });
          if (!output.ok) throw await refusalOf(output, endpoint.provider);
          return new Uint8Array(await output.arrayBuffer());
        }
        if (state.state === 'failed')
          throw new ModelError('engine_failed', state.error, endpoint.provider, false);
        if (state.state === 'cancelled') {
          throw new ModelError(
            'engine_failed',
            'the job was cancelled on the host',
            endpoint.provider,
            false,
          );
        }
        if (state.state === 'waiting' && state.reason !== held.job.waiting) {
          held.job.waiting = state.reason;
          this.moved(held);
        }
        if (state.state === 'running' && state.progress !== held.job.progress?.fraction) {
          delete held.job.waiting;
          held.job.progress = { fraction: state.progress };
          this.moved(held);
        }
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, RENDER_POLL_MS);
          signal.addEventListener(
            'abort',
            () => {
              clearTimeout(timer);
              resolve();
            },
            { once: true },
          );
        });
        signal.throwIfAborted();
      }
    } finally {
      signal.removeEventListener('abort', cancel);
    }
  }
}

/** Embeddings answer as one JSON document of vectors, in the order of
 *  the texts. */
async function embed(
  endpoint: Endpoint,
  model: string,
  input: JobInputs['embedding'],
  signal: AbortSignal,
): Promise<{ bytes: Uint8Array; mediaType: string; name: string }> {
  const res = await send(endpoint, '/v1/embeddings', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model, input: input.texts }),
    signal,
  });
  if (!res.ok) throw await refusalOf(res, endpoint.provider);
  const body = (await res.json()) as { data?: { embedding: number[]; index: number }[] };
  const vectors = (body.data ?? []).sort((a, b) => a.index - b.index).map((row) => row.embedding);
  return {
    bytes: Buffer.from(JSON.stringify(vectors), 'utf8'),
    mediaType: 'application/json',
    name: 'embeddings.json',
  };
}
