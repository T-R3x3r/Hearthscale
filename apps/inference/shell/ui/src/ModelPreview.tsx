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
} from '@hearthscale/ui';
import type { AudioSpeechRequest, CatalogModel } from '@hearthscale/contract';
import { post, request } from './daemon.ts';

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
  const [transcript, setTranscript] = useState<string | null>(null);
  const [reply, setReply] = useState<string | null>(null);
  const [reasoning, setReasoning] = useState('');
  const [embedding, setEmbedding] = useState<number[] | null>(null);
  const [ranked, setRanked] = useState<{ index: number; score: number; text: string }[] | null>(
    null,
  );
  const controller = useRef<AbortController | null>(null);
  const job = useRef<string | null>(null);
  const source = useRef<string | null>(null);
  const image = model.role === 'image';
  const speech = model.role === 'speech';
  const music = model.role === 'music';
  const embeds = model.role === 'embedding';
  const reranks = model.role === 'rerank';
  const chat = model.engine === 'llama.cpp' && !embeds && !reranks;
  const vision = chat && model.capabilities.vision;
  const textInput = chat || image || speech || music || embeds || reranks;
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
      if (source.current) URL.revokeObjectURL(source.current);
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
        const latest = [...entries].reverse().find((entry) => entry.fields.phase);
        if (latest) setPhase(latest.fields.phase!);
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
    setTranscript(null);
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
            : image
              ? 'Starting render…'
              : speech
                ? 'Generating speech…'
                : music
                  ? 'Generating music…'
                  : 'Transcribing audio…',
    );
    if (source.current) {
      URL.revokeObjectURL(source.current);
      source.current = null;
    }
    const active = new AbortController();
    controller.current = active;
    const read = async (response: Response) => {
      const content = await response.text();
      let value;
      try {
        value = JSON.parse(content);
      } catch {
        if (!response.ok) throw new Error(content.trim() || `Request failed (${response.status}).`);
        throw new Error('The runtime returned an unreadable response.');
      }
      if (!response.ok)
        throw new Error(String(value?.error?.message ?? `Request failed (${response.status}).`));
      return value;
    };
    try {
      if (embeds) {
        const response = await read(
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
        const response = await read(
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
          const data = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            const abort = () => reader.abort();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () =>
              reject(reader.error ?? new Error('The image could not be read.'));
            reader.onabort = () => reject(new DOMException('Cancelled', 'AbortError'));
            reader.onloadend = () => active.signal.removeEventListener('abort', abort);
            active.signal.addEventListener('abort', abort, { once: true });
            reader.readAsDataURL(imageFile);
          });
          active.signal.throwIfAborted();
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
        if (!response.ok) await read(response);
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
      } else if (image || music) {
        const started = await read(
          await call(music ? '/local/preview/music' : '/v1/images/generations', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(
              music
                ? { model: model.id, lyrics: input, instructions }
                : { model: model.id, prompt: input },
            ),
          }),
        );
        job.current = String(started.jobId);
        if (active.signal.aborted) {
          await post(`/control/renders/${job.current}/cancel`);
          setStatus('Cancelled.');
          return;
        }
        while (!active.signal.aborted) {
          const rendered = await read(
            await call(`/control/renders/${job.current}`, { signal: active.signal }),
          );
          if (rendered.state === 'done') {
            if (music) {
              const response = await call(`/local/renders/${job.current}/audio`, {
                signal: active.signal,
              });
              if (!response.ok) throw new Error('Generated audio could not be read');
              const address = URL.createObjectURL(await response.blob());
              source.current = address;
              setOutput(address);
            } else {
              const bytes = rendered.data?.[0]?.b64Json;
              if (typeof bytes !== 'string')
                throw new Error('The render finished without an image.');
              setOutput(`data:image/png;base64,${bytes}`);
            }
            setProgress(1);
            setStatus(music ? 'Audio ready.' : 'Image ready.');
            break;
          }
          if (rendered.state === 'failed') throw new Error(String(rendered.error));
          if (rendered.state === 'cancelled') {
            setStatus('Cancelled.');
            break;
          }
          setProgress(
            rendered.state === 'running' &&
              typeof rendered.progress === 'number' &&
              rendered.progress > 0
              ? rendered.progress
              : null,
          );
          setStatus(
            rendered.state === 'running'
              ? Number(rendered.progress) === 0
                ? 'Loading model weights…'
                : `${music ? 'Generating audio' : 'Rendering image'} ${Math.round(Number(rendered.progress) * 100)}%`
              : rendered.state === 'waiting'
                ? 'Waiting for the device…'
                : 'Queued…',
          );
          await new Promise((resolve) => setTimeout(resolve, 700));
        }
      } else if (speech) {
        const response = await call('/v1/audio/speech', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            model: model.id,
            input,
            response_format: 'wav',
          } satisfies AudioSpeechRequest),
          signal: active.signal,
        });
        if (!response.ok) await read(response);
        const address = URL.createObjectURL(await response.blob());
        source.current = address;
        setOutput(address);
        setStatus('Audio ready.');
      } else {
        if (!file) throw new Error('Choose a WAV audio file.');
        const body = new FormData();
        body.set('file', file);
        body.set('model', model.id);
        const response = await read(
          await call('/v1/audio/transcriptions', {
            method: 'POST',
            body,
            signal: active.signal,
          }),
        );
        setTranscript(String(response.text));
        setStatus('Transcription ready.');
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
                ? 'Optional lyrics. Put section tags such as [verse] or [chorus] on their own lines.'
                : hasUnsavedSettings
                  ? 'Uses saved defaults. Save your changes in the settings tabs before trying them.'
                  : 'Uses this model’s saved settings.'
            }
            value={input}
            disabled={pending}
            onChange={(event) => setInput(event.target.value)}
          />
        ) : (
          <div className="hs-settings-textarea">
            <SettingsFileInput
              label="Audio file"
              hint={
                hasUnsavedSettings
                  ? 'Uses saved defaults. Save your changes in the settings tabs before trying them.'
                  : 'Choose a WAV recording to transcribe with the saved settings.'
              }
              accept="audio/wav,.wav"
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
                        : speech
                          ? 'Generate speech'
                          : music
                            ? 'Generate music'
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
          detail={`${model.engine} · ${(model.sizeBytes / 1024 ** 3).toFixed(1)} GB of model assets${model.state === 'loading' ? ' · Loading into memory' : model.state === 'resident' ? ' · Model resident' : ''}. ${progress === null ? 'The runtime has not reported a measurable percentage yet.' : 'Progress reported by the runtime.'}`}
        />
      )}
      {startedAt !== null && (
        <details className="hs-server-log-disclosure" open={pending}>
          <summary>
            Technical details · {elapsed}s · request {requestId.current.slice(0, 8)}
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
          kind={image ? 'image' : 'audio'}
          source={output}
          label={image ? input : music ? 'Generated music' : 'Generated speech'}
        />
      )}
      {transcript !== null && <SettingsTextArea label="Transcript" value={transcript} readOnly />}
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
                sub={`Rank ${index + 1} · Document ${result.index + 1}`}
                value={result.score.toFixed(4)}
              />
            ))}
          </SettingsCard>
        </>
      )}
    </>
  );
}
