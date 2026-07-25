import {
  pairInitResponseSchema,
  pairPollResponseSchema,
  type PairInitResponse,
} from '@hearthscale/protocol';

export interface PairedDevice {
  deviceId: string;
  deviceToken: string;
}

export interface PairOptions {
  /** Broker HTTP base URL, e.g. `http://127.0.0.1:8080`. */
  brokerUrl: string;
  /** Called once with the code to show the user. */
  onCode?: (init: PairInitResponse) => void;
  signal?: AbortSignal;
}

/**
 * Client half of the device-code flow: ask for a code, show it, then poll
 * until the user has entered it on the website and the broker hands back a
 * device token. Responses are validated with the shared protocol schemas, so
 * the harness fails loudly if the broker ever drifts from the spec.
 */
export async function pairDevice(options: PairOptions): Promise<PairedDevice> {
  const base = options.brokerUrl.replace(/\/+$/, '');

  const init = pairInitResponseSchema.parse(
    await postJson(`${base}/pair/init`, {}, options.signal),
  );
  options.onCode?.(init);

  const expiresAt = new Date(init.expiresAt).getTime();
  const intervalMs = init.pollIntervalSeconds * 1000;

  for (;;) {
    if (options.signal?.aborted) throw new Error('pairing aborted');
    if (Date.now() >= expiresAt) throw new Error('pairing code expired before it was confirmed');

    await sleep(intervalMs, options.signal);

    const result = pairPollResponseSchema.parse(
      await postJson(`${base}/pair/poll`, { code: init.code }, options.signal),
    );

    if (result.status === 'complete') {
      return { deviceId: result.deviceId, deviceToken: result.deviceToken };
    }
    if (result.status === 'expired') throw new Error('pairing code expired');
  }
}

async function postJson(url: string, body: unknown, signal?: AbortSignal): Promise<unknown> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) {
    throw new Error(`${url} responded ${response.status} ${response.statusText}`);
  }
  return response.json();
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    // Deliberately *not* unref'd: while pairing there is no socket open, so
    // this timer is the only thing holding the event loop. Unref it and the
    // CLI exits mid-flow with "unsettled top-level await" instead of pairing.
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('aborted'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
