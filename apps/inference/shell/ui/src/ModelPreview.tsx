import { isTextRole } from './types.ts';
import { useEffect, useRef, useState } from 'react';
import {
  SettingsButton,
  ModelExecution,
  ServerLog,
  type ServerLogEntry,
  InfoRow,
  ModelMediaOutput,
  SettingsCard,
  SettingsSection,
  SettingsTextArea,
  SettingsFileInput,
  percentWords,
  sizeWords,
} from '@hearthscale/ui';
import type {
  CatalogModel,
  RenderAccepted,
  RenderKind,
  RenderRequest,
  RenderState,
  RenderUpload,
  UploadAccepted,
} from '@hearthscale/contract';
import { post, readJson, request } from './daemon.ts';

const RUNNING_WORDS: Record<RenderKind, string> = {
  image: 'Rendering image',
  video: 'Rendering video',
  music: 'Generating audio',
  speech: 'Generating speech',
  transcription: 'Transcribing audio',
  separation: 'Separating stems',
  upscale: 'Upscaling image',
  diarization: 'Finding speakers',
};

/** A file from this computer as a data URL, read until `signal` aborts. */
async function readDataUrl(file: File, signal: AbortSignal): Promise<string> {
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    const abort = () => reader.abort();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error(`${file.name} could not be read.`));
    reader.onabort = () => reject(new DOMException('Cancelled', 'AbortError'));
    reader.onloadend = () => signal.removeEventListener('abort', abort);
    signal.addEventListener('abort', abort, { once: true });
    reader.readAsDataURL(file);
  });
  signal.throwIfAborted();
  return data;
}

export function ModelPreview({
  model,
  hasUnsavedSettings,
}: {
  model: CatalogModel;
  hasUnsavedSettings: boolean;
}) {
  const [input, setInput] = useState('');
  const [instructions, setInstructions] = useState('');
  const [documents, setDocuments] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [pending, setPending] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [progress, setProgress] = useState<number | null>(null);
  const [logs, setLogs] = useState<ServerLogEntry[]>([]);
  const [logFailure, setLogFailure] = useState<string | null>(null);
  const [phase, setPhase] = useState<string | null>(null);
  const requestId = useRef('');
  const [status, setStatus] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const [output, setOutput] = useState<string | null>(null);
  const [stems, setStems] = useState<{ name: string; source: string }[]>([]);
  const [transcript, setTranscript] = useState<string | null>(null);
  const [turns, setTurns] = useState<string | null>(null);
  const [reply, setReply] = useState<string | null>(null);
  const [reasoning, setReasoning] = useState('');
  const [embedding, setEmbedding] = useState<number[] | null>(null);
  const [ranked, setRanked] = useState<{ index: number; score: number; text: string }[] | null>(
    null,
  );
  const controller = useRef<AbortController | null>(null);
  const job = useRef<string | null>(null);
  const sources = useRef<string[]>([]);
  const image = model.role === 'image';
  const video = model.role === 'video';
  const separates = model.role === 'separation';
  const upscales = model.role === 'upscale';
  const diarizes = model.role === 'diarization';
  const speech = model.role === 'speech';
  const music = model.role === 'music';
  const embeds = model.role === 'embedding';
  const reranks = model.role === 'rerank';
  const chat = isTextRole(model.role) && !embeds && !reranks;
  const vision = chat && model.capabilities.vision;
  const textInput = chat || image || video || speech || music || embeds || reranks;
  const takesLyrics = 'lyrics' in ((model.jobs.music?.input.properties ?? {}) as object);
  const textArea = textInput && (!music || takesLyrics);
  const documentLines = documents
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const cancel = () => {
    setStatus('Cancelled.');
    controller.current?.abort();
    if (job.current) void post(`/control/renders/${job.current}/cancel`);
    job.current = null;
  };
  useEffect(
    () => () => {
      controller.current?.abort();
      if (job.current) void post(`/control/renders/${job.current}/cancel`);
      for (const address of sources.current) URL.revokeObjectURL(address);
    },
    [],
  );

  useEffect(() => {
    if (startedAt === null) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const response = await request('/local/logs');
        if (!response.ok) throw new Error('Server diagnostics could not be read');
        const result = (await response.json()) as { entries: ServerLogEntry[] };
        if (!live) return;
        const entries = result.entries.filter(
          (entry) =>
            entry.time >= startedAt &&
            (entry.fields.request_id === requestId.current ||
              entry.fields.job_id === job.current ||
              entry.fields.model === model.id ||
              entry.fields.runtime === model.engine),
        );
        setLogs(entries);
        setLogFailure(null);
      } catch (error) {
        if (live) setLogFailure(String(error));
      } finally {
        if (live && pending) timer = setTimeout(() => void poll(), 700);
      }
    };
    void poll();
    const tick = pending
      ? setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000)
      : undefined;
    return () => {
      live = false;
      clearTimeout(timer);
      clearInterval(tick);
    };
  }, [pending, startedAt, model.id, model.engine]);

  const run = async () => {
    if (pending) return;
    requestId.current = crypto.randomUUID();
    job.current = null;
    setStartedAt(Date.now());
    setElapsed(0);
    setLogs([]);
    setPhase(null);
    setProgress(null);
    const call = (path: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      headers.set('x-hearthscale-request-id', requestId.current);
      return request(path, { ...init, headers });
    };
    setPending(true);
    setFailure(null);
    setOutput(null);
    setStems([]);
    setTranscript(null);
    setTurns(null);
    setReply(null);
    setReasoning('');
    setEmbedding(null);
    setRanked(null);
    setStatus(
      embeds
        ? 'Creating embedding…'
        : reranks
          ? 'Ranking documents…'
          : chat
            ? 'Generating reply…'
            : image || video
              ? 'Starting render…'
              : speech
                ? 'Generating speech…'
                : music
                  ? 'Generating music…'
                  : separates
                    ? 'Separating stems…'
                    : upscales
                      ? 'Upscaling image…'
                      : diarizes
                        ? 'Finding speakers…'
                        : 'Transcribing audio…',
    );
    for (const address of sources.current) URL.revokeObjectURL(address);
    sources.current = [];
    const active = new AbortController();
    controller.current = active;
    try {
      if (embeds) {
        const response = await readJson<{ data?: { embedding?: unknown }[] }>(
          await call('/v1/embeddings', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ model: model.id, input, encoding_format: 'float' }),
            signal: active.signal,
          }),
        );
        const vector: unknown = response.data?.[0]?.embedding;
        if (
          !Array.isArray(vector) ||
          !vector.length ||
          vector.some((value) => typeof value !== 'number')
        )
          throw new Error('The model returned no numeric embedding.');
        setEmbedding(vector as number[]);
        setStatus('Embedding ready.');
      } else if (reranks) {
        const response = await readJson<{ results?: unknown }>(
          await call('/v1/rerank', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              model: model.id,
              query: input,
              documents: documentLines,
              return_documents: true,
            }),
            signal: active.signal,
          }),
        );
        const results: unknown = response.results;
        if (!Array.isArray(results) || !results.length)
          throw new Error('The model returned no ranked documents.');
        if (
          results.some(
            (result) =>
              !Number.isInteger(result.index) ||
              result.index < 0 ||
              result.index >= documentLines.length ||
              typeof result.relevance_score !== 'number' ||
              !Number.isFinite(result.relevance_score),
          )
        )
          throw new Error('The model returned an unreadable document ranking.');
        setRanked(
          results.map(
            (result: { index: number; relevance_score: number; document?: { text?: string } }) => ({
              index: result.index,
              score: result.relevance_score,
              text: result.document?.text ?? documentLines[result.index] ?? '',
            }),
          ),
        );
        setStatus('Ranking ready.');
      } else if (chat) {
        let content: string | { type: string; text?: string; image_url?: { url: string } }[] =
          input;
        if (vision && imageFile) {
          const data = await readDataUrl(imageFile, active.signal);
          content = [
            { type: 'text', text: input },
            { type: 'image_url', image_url: { url: data } },
          ];
        }
        const response = await call('/v1/chat/completions', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            model: model.id,
            messages: [{ role: 'user', content }],
            stream: true,
          }),
          signal: active.signal,
        });
        if (!response.ok) await readJson(response);
        const reader = response.body?.getReader();
        if (!reader) throw new Error('The runtime returned no response stream.');
        const decoder = new TextDecoder();
        let buffer = '',
          text = '',
          thinking = '';
        setStatus('Generating reply…');
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
            let cut: number;
            while ((cut = buffer.indexOf('\n\n')) >= 0) {
              const frame = buffer.slice(0, cut);
              buffer = buffer.slice(cut + 2);
              for (const line of frame.split('\n')) {
                if (!line.startsWith('data:')) continue;
                const raw = line.slice(5).trim();
                if (!raw || raw === '[DONE]') continue;
                const part = JSON.parse(raw);
                if (part.error) throw new Error(part.error.message ?? 'Generation failed');
                const delta = part.choices?.[0]?.delta;
                if (typeof delta?.content === 'string') {
                  text += delta.content;
                  setReply(text);
                }
                if (typeof delta?.reasoning_content === 'string') {
                  thinking += delta.reasoning_content;
                  setReasoning(thinking);
                }
              }
            }
          }
        } finally {
          reader.releaseLock();
        }
        if (!text && !thinking) throw new Error('The model finished without returning text.');
        setStatus('Reply ready.');
        setProgress(1);
      } else {
        const kind: RenderKind = image
          ? 'image'
          : video
            ? 'video'
            : music
              ? 'music'
              : speech
                ? 'speech'
                : separates
                  ? 'separation'
                  : upscales
                    ? 'upscale'
                    : diarizes
                      ? 'diarization'
                      : 'transcription';
        let jobInput: RenderRequest['input'];
        if (kind === 'image' || kind === 'video') jobInput = { prompt: input };
        else if (kind === 'music')
          jobInput = { prompt: instructions, ...(takesLyrics && input && { lyrics: input }) };
        else if (kind === 'speech') jobInput = { text: input };
        else {
          if (!file) throw new Error(upscales ? 'Choose a picture.' : 'Choose a WAV audio file.');
          const uploaded = await readJson<UploadAccepted>(
            await call('/control/uploads', {
              method: 'POST',
              headers: { 'content-type': upscales ? file.type : 'audio/wav' },
              body: file,
              signal: active.signal,
            }),
          );
          const asset: RenderUpload = { upload: uploaded.upload };
          jobInput = upscales ? { image: asset } : { audio: asset };
        }
        const request: RenderRequest = {
          kind,
          model: model.id,
          input: jobInput,
          priority: 'interactive',
        };
        const started = await readJson<RenderAccepted>(
          await call('/control/renders', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(request),
          }),
        );
        job.current = started.jobId;
        if (active.signal.aborted) {
          await post(`/control/renders/${job.current}/cancel`);
          setStatus('Cancelled.');
          return;
        }
        while (!active.signal.aborted) {
          const rendered = await readJson<RenderState>(
            await call(`/control/renders/${job.current}`, { signal: active.signal }),
          );
          if (rendered.state === 'completed') {
            const read = async (index: number) => {
              const response = await call(`/control/renders/${job.current}/outputs/${index}`, {
                signal: active.signal,
              });
              if (!response.ok) await readJson(response);
              return response;
            };
            if (kind === 'diarization') {
              const spoken = (rendered.data?.turns ?? []) as {
                start: number;
                end: number;
                speaker: number;
              }[];
              setTurns(
                spoken
                  .map(
                    (turn) =>
                      `${turn.start.toFixed(1)}–${turn.end.toFixed(1)} s: speaker ${turn.speaker}`,
                  )
                  .join('\n'),
              );
            } else if (kind === 'transcription') setTranscript(await (await read(0)).text());
            else if (kind === 'separation') {
              const made: { name: string; source: string }[] = [];
              for (const [index, written] of rendered.outputs.entries()) {
                const address = URL.createObjectURL(await (await read(index)).blob());
                sources.current.push(address);
                made.push({ name: written.name.replace(/\.wav$/, ''), source: address });
              }
              setStems(made);
            } else {
              const address = URL.createObjectURL(await (await read(0)).blob());
              sources.current.push(address);
              setOutput(address);
            }
            setProgress(1);
            setStatus(
              kind === 'image' || kind === 'upscale'
                ? 'Image ready.'
                : kind === 'video'
                  ? 'Video ready.'
                  : kind === 'transcription'
                    ? 'Transcription ready.'
                    : kind === 'diarization'
                      ? 'Speakers ready.'
                      : 'Audio ready.',
            );
            break;
          }
          if (rendered.state === 'failed') throw new Error(rendered.error);
          if (rendered.state === 'cancelled') {
            setStatus('Cancelled.');
            break;
          }
          setProgress(
            rendered.state === 'running' && rendered.progress > 0 ? rendered.progress : null,
          );
          setPhase(rendered.state === 'running' ? (rendered.phase ?? null) : null);
          setStatus(
            rendered.state === 'running'
              ? rendered.progress === 0
                ? 'Loading model weights…'
                : `${RUNNING_WORDS[kind]} ${percentWords(rendered.progress)}`
              : rendered.state === 'waiting'
                ? 'Waiting for the device…'
                : 'Queued…',
          );
          await new Promise((resolve) => setTimeout(resolve, 700));
        }
      }
    } catch (error) {
      if (active.signal.aborted) setStatus('Cancelled.');
      else {
        setStatus('');
        setFailure(error instanceof Error ? error.message : String(error));
      }
    } finally {
      controller.current = null;
      setPending(false);
    }
  };
  return (
    <>
      <SettingsSection first>Try this model</SettingsSection>
      <SettingsCard>
        {music && (
          <SettingsTextArea
            label="Music description"
            hint="Describe genre, tempo, instruments, mood and vocals. For instrumental music, say so here."
            value={instructions}
            disabled={pending}
            onChange={(event) => setInstructions(event.target.value)}
          />
        )}
        {textInput ? (
          textArea && (
            <SettingsTextArea
              label={
                music
                  ? 'Lyrics'
                  : speech
                    ? 'Text to speak'
                    : embeds
                      ? 'Text to embed'
                      : reranks
                        ? 'Query'
                        : 'Prompt'
              }
              hint={
                music
                  ? 'Lyrics, passed as written. Put section tags such as [verse] or [chorus] on their own lines; the model card says how to ask for an instrumental piece.'
                  : hasUnsavedSettings
                    ? 'Uses saved defaults. Save your changes in the settings tabs before trying them.'
                    : 'Uses this model’s saved settings.'
              }
              value={input}
              disabled={pending}
              onChange={(event) => setInput(event.target.value)}
            />
          )
        ) : (
          <div className="hs-settings-textarea">
            <SettingsFileInput
              label={upscales ? 'Picture' : 'Audio file'}
              hint={
                upscales
                  ? 'Choose a PNG or JPEG picture to upscale.'
                  : separates
                    ? 'Choose a 44.1 kHz WAV recording to separate into stems.'
                    : diarizes
                      ? 'Choose a mono, 16-bit WAV recording to find its speakers.'
                      : hasUnsavedSettings
                        ? 'Uses saved defaults. Save your changes in the settings tabs before trying them.'
                        : 'Choose a WAV recording to transcribe with the saved settings.'
              }
              accept={upscales ? 'image/png,image/jpeg,.png,.jpg,.jpeg' : 'audio/wav,.wav'}
              disabled={pending}
              onChange={setFile}
            />
          </div>
        )}
        {vision && (
          <div className="hs-settings-textarea">
            <SettingsFileInput
              label="Image to understand"
              hint="Optional PNG, JPEG or WebP image from this computer."
              accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
              disabled={pending}
              onChange={setImageFile}
            />
          </div>
        )}
        {reranks && (
          <SettingsTextArea
            label="Documents"
            hint="One document per line. The model ranks them by relevance to your query."
            value={documents}
            disabled={pending}
            onChange={(event) => setDocuments(event.target.value)}
          />
        )}
        <div className="hs-settings-actions hs-model-runtime-actions">
          {pending ? (
            <SettingsButton label="Cancel" onClick={cancel} />
          ) : (
            <SettingsButton
              disabled={
                music
                  ? !instructions.trim()
                  : textInput
                    ? !input.trim() || (reranks && !documentLines.length)
                    : !file
              }
              onClick={() => void run()}
              label={
                embeds
                  ? 'Create embedding'
                  : reranks
                    ? 'Rank documents'
                    : chat
                      ? 'Generate reply'
                      : image
                        ? 'Generate image'
                        : video
                          ? 'Generate video'
                          : speech
                            ? 'Generate speech'
                            : music
                              ? 'Generate music'
                              : separates
                                ? 'Separate stems'
                                : upscales
                                  ? 'Upscale image'
                                  : diarizes
                                    ? 'Find speakers'
                                    : 'Transcribe'
              }
            />
          )}
        </div>
      </SettingsCard>
      {pending && (
        <ModelExecution
          phase={phase ?? status}
          elapsed={elapsed}
          progress={progress}
          detail={`${model.engine}, ${sizeWords(model.sizeBytes)} of model assets${model.state === 'loading' ? ', loading into memory' : model.state === 'resident' ? ', resident in memory' : ''}. ${progress === null ? 'The runtime has not reported a measurable percentage yet.' : 'Progress reported by the runtime.'}`}
        />
      )}
      {startedAt !== null && (
        <details className="hs-server-log-disclosure" open={pending}>
          <summary>
            Technical details ({elapsed}s, request {requestId.current.slice(0, 8)})
          </summary>
          <ServerLog entries={logs} />
          {logFailure && <p className="hs-model-error">{logFailure}</p>}
        </details>
      )}
      {status && !pending && (
        <p className="hs-model-settings-note" role="status">
          {status}
        </p>
      )}
      {failure && (
        <p className="hs-model-error" role="alert">
          {failure}
        </p>
      )}
      {output && (
        <ModelMediaOutput
          kind={image || upscales ? 'image' : video ? 'video' : 'audio'}
          source={output}
          label={
            image || video
              ? input
              : upscales
                ? 'Upscaled image'
                : music
                  ? 'Generated music'
                  : 'Generated speech'
          }
        />
      )}
      {stems.map((stem) => (
        <ModelMediaOutput key={stem.name} kind="audio" source={stem.source} label={stem.name} />
      ))}
      {transcript !== null && <SettingsTextArea label="Transcript" value={transcript} readOnly />}
      {turns !== null && <SettingsTextArea label="Speaker turns" value={turns} readOnly />}
      {reasoning && <SettingsTextArea label="Reasoning" value={reasoning} readOnly />}
      {reply !== null && <SettingsTextArea label="Reply" value={reply} readOnly />}
      {embedding && (
        <SettingsCard>
          <InfoRow title="Embedding dimensions" value={embedding.length.toLocaleString()} />
          <SettingsTextArea
            label={embedding.length > 16 ? 'First 16 values' : 'Embedding values'}
            value={JSON.stringify(embedding.slice(0, 16), null, 2)}
            readOnly
          />
        </SettingsCard>
      )}
      {ranked && (
        <>
          <SettingsSection>Ranked documents</SettingsSection>
          <SettingsCard>
            {ranked.map((result, index) => (
              <InfoRow
                key={result.index}
                title={result.text}
                sub={`Rank ${index + 1}, document ${result.index + 1}`}
                value={result.score.toFixed(4)}
              />
            ))}
          </SettingsCard>
        </>
      )}
    </>
  );
}
