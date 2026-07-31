import { CodeBlock } from '@hearthscale/ui';

const frame: React.CSSProperties = { maxWidth: 640 };

export function TypeScript() {
  return (
    <div style={frame}>
      <CodeBlock
        language="ts"
        code={`export async function pair(code: string) {
  const response = await fetch('/api/devices/pair', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
  if (!response.ok) throw new Error('Pairing failed');
  return response.json();
}`}
      />
    </div>
  );
}

export function Shell() {
  return (
    <div style={frame}>
      <CodeBlock
        language="bash"
        code={`hearthscale serve --model qwen3-14b-q4_k_m
# listening on 127.0.0.1:11434 · relay connected`}
      />
    </div>
  );
}

/** No language on the fence — the header falls back to "code". */
export function Unlabelled() {
  return (
    <div style={frame}>
      <CodeBlock code={`GPU  Apple M2 Pro · 32 GB
tok/s  41.8`} />
    </div>
  );
}
