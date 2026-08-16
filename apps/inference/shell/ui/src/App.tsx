import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Card,
  HearthPulse,
  HelpIcon,
  IconButton,
  ListRow,
  Lockup,
  Modal,
  MonoLabel,
  SectionLabel,
  StackedLockup,
} from '@hearthscale/ui';

const BASE = 'http://127.0.0.1:7283';

interface Host {
  endpointId: string;
  backend: string;
  vramBytes: number;
  engineReady: boolean;
  version: string;
  tier: string;
  bundleVersion: string;
}

interface ModelStatus {
  id: string;
  state: 'cold' | 'loading' | 'resident';
}

interface ModelInfo {
  id: string;
  name: string;
  role: string;
  contextLength: number;
}

interface Download {
  modelId: string;
  receivedBytes: number;
  totalBytes: number;
}

interface Peer {
  id: string;
  connectedAt: number;
}

async function get<T>(path: string): Promise<T> {
  const resp = await fetch(`${BASE}${path}`);
  if (!resp.ok) throw new Error(`${path}: ${resp.status}`);
  return resp.json() as Promise<T>;
}

async function post(path: string, body?: unknown): Promise<void> {
  await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const gb = (bytes: number) => `${(bytes / 1024 ** 3).toFixed(1)} GB`;
const shortKey = (id: string) => `${id.slice(0, 8)}…${id.slice(-8)}`;

export function App() {
  const [host, setHost] = useState<Host | null>(null);
  const [models, setModels] = useState<ModelStatus[]>([]);
  const [bundle, setBundle] = useState<ModelInfo[]>([]);
  const [downloads, setDownloads] = useState<Download[]>([]);
  const [grants, setGrants] = useState<string[]>([]);
  const [peers, setPeers] = useState<Peer[]>([]);
  const [stopped, setStopped] = useState(false);
  const [unreachable, setUnreachable] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [h, m, b, d, g, p] = await Promise.all([
        get<Host>('/local/host'),
        get<ModelStatus[]>('/control/models'),
        get<{ models: ModelInfo[] }>('/control/bundle'),
        get<Download[]>('/control/downloads'),
        get<string[]>('/local/grants'),
        get<Peer[]>('/local/peers'),
      ]);
      setHost(h);
      setModels(m);
      setBundle(b.models);
      setDownloads(d);
      setGrants(g);
      setPeers(p);
      setUnreachable(false);
    } catch {
      setUnreachable(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(refresh, 2000);
    return () => clearInterval(timer);
  }, [refresh]);

  if (stopped) {
    return (
      <Center>
        <Lockup />
        <p style={{ color: 'var(--fg2)' }}>The inference server was stopped. You can close this window.</p>
      </Center>
    );
  }

  if (!host) {
    return (
      <Center>
        <HearthPulse state="thinking" size={18} />
        <p style={{ color: 'var(--fg2)' }}>
          {unreachable ? 'Waiting for the local daemon…' : 'Connecting…'}
        </p>
      </Center>
    );
  }

  const setupRunning = !host.engineReady || downloads.length > 0;
  return setupRunning ? (
    <Onboarding host={host} downloads={downloads} models={models} bundle={bundle} />
  ) : (
    <Dashboard
      host={host}
      models={models}
      bundle={bundle}
      grants={grants}
      peers={peers}
      onStop={async () => {
        await post('/local/quit');
        setStopped(true);
      }}
    />
  );
}

function Center({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 16,
      }}
    >
      {children}
    </div>
  );
}

function Onboarding({
  host,
  downloads,
  models,
  bundle,
}: {
  host: Host;
  downloads: Download[];
  models: ModelStatus[];
  bundle: ModelInfo[];
}) {
  const total = models.length;
  const done = total - downloads.length;
  const name = (id: string) => bundle.find((m) => m.id === id)?.name ?? id;
  return (
    <Center>
      <div style={{ marginBottom: 12 }}>
        <StackedLockup scale={1.5} />
      </div>
      <div style={{ textAlign: 'center', maxWidth: 380 }}>
        <h2 style={{ margin: '0 0 6px', fontSize: 17, fontWeight: 700 }}>
          Setting up your local AI
        </h2>
        <p style={{ margin: 0, color: 'var(--fg2)', fontSize: 12 }}>
          Hearthscale downloads its models once. Everything after this runs on
          your {host.backend === 'Cuda' ? 'GPU' : 'computer'}, fully private.
        </p>
      </div>
      <div style={{ width: 380, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {!host.engineReady && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <HearthPulse state="thinking" size={12} />
            <span style={{ fontSize: 13, color: 'var(--fg2)' }}>Preparing engines…</span>
          </div>
        )}
        {downloads.map((d) => (
          <ProgressRow
            key={d.modelId}
            label={name(d.modelId)}
            fraction={d.totalBytes ? d.receivedBytes / d.totalBytes : 0}
          />
        ))}
        {downloads.length === 0 && host.engineReady === false && done === total && (
          <MonoLabel>verifying files…</MonoLabel>
        )}
      </div>
      <MonoLabel>
        {done}/{total} models ready
      </MonoLabel>
    </Center>
  );
}

function ProgressRow({ label, fraction }: { label: string; fraction: number }) {
  return (
    <div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: 12,
          marginBottom: 4,
        }}
      >
        <span>{label}</span>
        <span style={{ color: 'var(--fg2)' }}>{Math.round(fraction * 100)}%</span>
      </div>
      <div style={{ height: 9, borderRadius: 5, background: 'var(--line)' }}>
        <div
          style={{
            height: 9,
            borderRadius: 5,
            width: `${Math.round(fraction * 100)}%`,
            background: 'linear-gradient(90deg, var(--gold2), var(--gold))',
            transition: 'width 0.5s',
          }}
        />
      </div>
    </div>
  );
}

function Dashboard({
  host,
  models,
  bundle,
  grants,
  peers,
  onStop,
}: {
  host: Host;
  models: ModelStatus[];
  bundle: ModelInfo[];
  grants: string[];
  peers: Peer[];
  onStop: () => Promise<void>;
}) {
  const [copied, setCopied] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const info = (id: string) => bundle.find((m) => m.id === id);

  return (
    <div
      style={{
        maxWidth: 720,
        margin: '0 auto',
        padding: '28px 24px 40px',
        display: 'flex',
        flexDirection: 'column',
        gap: 20,
      }}
    >
      {/* The Lockup carries 10px of internal lead-in; pull it back so the
          mark sits flush with the card edges. */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginLeft: -10,
        }}
      >
        <Lockup />
        <MonoLabel>
          {host.tier} bundle v{host.bundleVersion} · hearthd {host.version}
        </MonoLabel>
      </header>

      <section>
        <SectionLabel>Models on this device</SectionLabel>
        <Card flush>
          {models.map((m, i) => (
            <ListRow key={m.id} divided={i > 0}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1 }}>
                <StateDot state={m.state} />
                <span style={{ fontSize: 13.5 }}>{info(m.id)?.name ?? m.id}</span>
                <MonoLabel>{info(m.id)?.role ?? ''}</MonoLabel>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 12, color: 'var(--fg2)' }}>
                  {info(m.id)?.role === 'image' ? 'on demand' : stateLabel(m.state)}
                </span>
                {m.state === 'resident' && (
                  <Button size="sm" variant="ghost" onClick={() => post('/control/evict', { id: m.id })}>
                    Stop
                  </Button>
                )}
                {m.state === 'cold' && info(m.id)?.role !== 'image' && (
                  <Button size="sm" variant="ghost" onClick={() => post('/control/load', { id: m.id })}>
                    Start
                  </Button>
                )}
              </div>
            </ListRow>
          ))}
        </Card>
      </section>

      <section>
        <SectionLabel>Connected devices</SectionLabel>
        <Card flush>
          {peers.length === 0 && (
            <ListRow>
              <span style={{ fontSize: 13, color: 'var(--fg3)' }}>
                Nothing is connected right now. Devices you grant access appear here while they use
                this computer's models.
              </span>
            </ListRow>
          )}
          {peers.map((p, i) => (
            <ListRow key={p.id} divided={i > 0}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1 }}>
                <span
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: 4,
                    background: '#3fae5a',
                    display: 'inline-block',
                  }}
                />
                <MonoLabel size={11}>{shortKey(p.id)}</MonoLabel>
              </div>
              <span style={{ fontSize: 12, color: 'var(--fg2)' }}>
                since {new Date(p.connectedAt * 1000).toLocaleTimeString()}
              </span>
            </ListRow>
          ))}
        </Card>
      </section>

      <section>
        <SectionLabel>Access grants</SectionLabel>
        <Card flush>
          {grants.length === 0 && (
            <ListRow>
              <span style={{ fontSize: 13, color: 'var(--fg3)' }}>
                No device has a standing grant. When a new device asks, you approve it right here on
                this computer.
              </span>
            </ListRow>
          )}
          {grants.map((g, i) => (
            <ListRow key={g} divided={i > 0}>
              <MonoLabel size={11}>{shortKey(g)}</MonoLabel>
              <Button size="sm" variant="outline" onClick={() => post('/local/revoke', { id: g })}>
                Revoke
              </Button>
            </ListRow>
          ))}
        </Card>
      </section>

      <section>
        <SectionLabel>This device</SectionLabel>
        <Card>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 13 }}>Endpoint id</span>
                  <IconButton
                    aria-label="What can I do with this?"
                    size="sm"
                    variant="ghost"
                    onClick={() => setHelpOpen(true)}
                  >
                    <HelpIcon />
                  </IconButton>
                </div>
                <MonoLabel size={10.5}>{host.endpointId}</MonoLabel>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  void navigator.clipboard.writeText(host.endpointId);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
              >
                {copied ? 'Copied' : 'Copy'}
              </Button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 13, color: 'var(--fg2)' }}>
                {host.backend} · {gb(host.vramBytes)} VRAM
              </span>
              <Button size="sm" variant="outline" onClick={() => void onStop()}>
                Quit Hearthscale
              </Button>
            </div>
          </div>
        </Card>
      </section>

      {helpOpen && (
        <Modal title="What this device serves" onClose={() => setHelpOpen(false)}>
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              fontSize: 13,
              lineHeight: 1.55,
              color: 'var(--fg2)',
            }}
          >
            <p style={{ margin: 0 }}>
              This app runs the models above on your own hardware and serves them to other
              apps. Nothing you send them leaves your devices.
            </p>
            <p style={{ margin: 0 }}>
              <strong style={{ color: 'var(--fg)' }}>On this computer</strong> — any tool that
              speaks the OpenAI API can use your models at{' '}
              <MonoLabel size={11}>http://127.0.0.1:7283/v1</MonoLabel>: chat completions,
              image generation, model listing. No key, no account, no internet needed.
            </p>
            <p style={{ margin: 0 }}>
              <strong style={{ color: 'var(--fg)' }}>From your other devices</strong> — the
              endpoint id below is this device's address and public key in one. Enter it in a
              Hearthscale app on another device and it can chat with these models over an
              end-to-end encrypted connection, from anywhere. The first time a new device
              connects, this computer asks you before letting it in — and you can revoke any
              device under Access grants.
            </p>
            <p style={{ margin: 0 }}>
              A Hearthscale account will make that pairing automatic across your devices.
              Everything on this screen works without one.
            </p>
          </div>
        </Modal>
      )}
    </div>
  );
}

function stateLabel(state: ModelStatus['state']): string {
  if (state === 'resident') return 'running';
  if (state === 'loading') return 'starting…';
  return 'not running';
}

function StateDot({ state }: { state: ModelStatus['state'] }) {
  if (state === 'loading') return <HearthPulse state="thinking" size={10} />;
  return (
    <span
      style={{
        width: 7,
        height: 7,
        borderRadius: 4,
        display: 'inline-block',
        background: state === 'resident' ? '#3fae5a' : 'var(--line2)',
      }}
    />
  );
}
