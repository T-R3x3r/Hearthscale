/**
 * Jobs: one request of a non-chat kind on a card, from submission to a
 * result of assets. An image runs as a Server render job, followed until
 * it ends and cancelled on the host when the caller cancels; music,
 * speech, transcription and embedding run over the synchronous routes,
 * and a synchronous route is a job that completes in one step. Every
 * move of a job is a `job.progress` frame; the result assets belong to
 * the session the job ran for, or else to the app.
 */
import { randomBytes } from 'node:crypto';
import type {
  AssetOwner,
  Job,
  JobInput,
  JobInputs,
  JobKind,
  ModelCard,
  PlatformEvent,
  RenderJob,
} from '@hearthscale/contract';
import type { AssetStore } from '../session/assets.ts';
import { ModelError, refusalOf, send, type Endpoint } from './openai.ts';
import type { ModelRegistry } from './registry.ts';

/** How often a render job is asked where it stands. */
const RENDER_POLL_MS = 1_000;

/** How many ended jobs stay readable. */
const KEPT_JOBS = 200;

export interface JobsOptions {
  models: ModelRegistry;
  assets: AssetStore;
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

  /** Every job an app submitted, newest first. */
  list(app: string): Job[] {
    return [...this.held.values()]
      .map((h) => h.job)
      .filter((j) => j.app === app)
      .reverse();
  }

  get(id: string): Job | null {
    return this.held.get(id)?.job ?? null;
  }

  /** Submits one job on a card and answers it queued; the work runs on. */
  submit(
    kind: JobKind,
    input: JobInput,
    card: ModelCard,
    owner: { app: string; session?: string },
  ): Job {
    const id = randomBytes(8).toString('hex');
    const job: Job = {
      id,
      kind,
      app: owner.app,
      ...(owner.session && { session: owner.session }),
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
    void this.run(held, input, card);
    return job;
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
    const owner: AssetOwner = held.job.session
      ? { kind: 'session', id: held.job.session }
      : { kind: 'app', id: held.job.app };
    const signal = held.controller.signal;
    try {
      if (!endpoint) throw new Error(`no provider "${card.provider}" answers on this computer`);
      held.job.status = 'running';
      this.moved(held);
      let outputs: { bytes: Uint8Array; mediaType: string; name: string }[];
      switch (held.job.kind) {
        case 'image':
          outputs = await this.render(held, endpoint, model, input as JobInputs['image'], signal);
          break;
        case 'music':
        case 'speech':
          outputs = [await audio(endpoint, model, held.job.kind, input, signal)];
          break;
        case 'transcription':
          outputs = [
            await this.transcribe(endpoint, model, input as JobInputs['transcription'], signal),
          ];
          break;
        case 'embedding':
          outputs = [await embed(endpoint, model, input as JobInputs['embedding'], signal)];
          break;
      }
      const result: string[] = [];
      for (const output of outputs) {
        const asset = await this.options.assets.publish(
          output.bytes,
          output.mediaType,
          owner,
          output.name,
        );
        result.push(asset.id);
      }
      this.end(held, { status: 'completed', result });
    } catch (e) {
      if (signal.aborted) {
        this.end(held, { status: 'cancelled' });
        return;
      }
      this.end(held, { status: 'failed', error: e instanceof Error ? e.message : String(e) });
    }
  }

  /** One picture: the Server answers a job at once and renders it from
   *  its queue; the job is followed until it ends. */
  private async render(
    held: Held,
    endpoint: Endpoint,
    model: string,
    input: JobInputs['image'],
    signal: AbortSignal,
  ): Promise<{ bytes: Uint8Array; mediaType: string; name: string }[]> {
    const submitted = await send(endpoint, '/v1/images/generations', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model,
        prompt: input.prompt,
        ...(input.size && { size: input.size }),
      }),
      signal,
    });
    if (!submitted.ok) throw await refusalOf(submitted, endpoint.provider);
    const { jobId } = (await submitted.json()) as { jobId: string };
    const cancel = () => {
      void send(endpoint, `/control/renders/${jobId}/cancel`, { method: 'POST' }).catch(() => {});
    };
    signal.addEventListener('abort', cancel, { once: true });
    try {
      for (;;) {
        const res = await send(endpoint, `/control/renders/${jobId}`, { signal });
        if (!res.ok) throw await refusalOf(res, endpoint.provider);
        const state = (await res.json()) as RenderJob;
        if (state.state === 'done') {
          return (state.data ?? []).map((image, i) => ({
            bytes: Buffer.from(image.b64Json, 'base64'),
            mediaType: 'image/png',
            name: `image-${i + 1}.png`,
          }));
        }
        if (state.state === 'failed')
          throw new ModelError('engine_failed', state.error, endpoint.provider, false);
        if (state.state === 'cancelled') {
          throw new ModelError(
            'engine_failed',
            'the render was cancelled on the host',
            endpoint.provider,
            false,
          );
        }
        if (state.state === 'running') {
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

  /** A WAV asset the caller holds, as the transcription route's file. */
  private async transcribe(
    endpoint: Endpoint,
    model: string,
    input: JobInputs['transcription'],
    signal: AbortSignal,
  ): Promise<{ bytes: Uint8Array; mediaType: string; name: string }> {
    const { assets } = this.options;
    const asset = assets.get(input.audio);
    if (!asset) throw new Error(`no asset ${input.audio}`);
    const { readFile } = await import('node:fs/promises');
    const audioBytes = await readFile(assets.path(input.audio));
    const form = new FormData();
    form.set('model', model);
    if (input.language) form.set('language', input.language);
    form.set('file', new Blob([audioBytes], { type: 'audio/wav' }), 'input.wav');
    const res = await send(endpoint, '/v1/audio/transcriptions', {
      method: 'POST',
      body: form,
      signal,
    });
    if (!res.ok) throw await refusalOf(res, endpoint.provider);
    const { text } = (await res.json()) as { text: string };
    return { bytes: Buffer.from(text, 'utf8'), mediaType: 'text/plain', name: 'transcript.txt' };
  }
}

/** Speech and music both answer WAV on the speech route; music carries
 *  its description and its length. */
async function audio(
  endpoint: Endpoint,
  model: string,
  kind: 'music' | 'speech',
  input: JobInput,
  signal: AbortSignal,
): Promise<{ bytes: Uint8Array; mediaType: string; name: string }> {
  const body =
    kind === 'speech'
      ? {
          model,
          input: (input as JobInputs['speech']).text,
          ...((input as JobInputs['speech']).voice && {
            voice: (input as JobInputs['speech']).voice,
          }),
        }
      : {
          model,
          input: '',
          instructions: (input as JobInputs['music']).prompt,
          duration: (input as JobInputs['music']).seconds,
        };
  const res = await send(endpoint, '/v1/audio/speech', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) throw await refusalOf(res, endpoint.provider);
  return {
    bytes: new Uint8Array(await res.arrayBuffer()),
    mediaType: 'audio/wav',
    name: `${kind}.wav`,
  };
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
