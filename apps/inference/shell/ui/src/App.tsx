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
import { PluginPanels } from './plugins.tsx';

const BASE = 'http://127.0.0.1:7283';

interface Host {
  endpointId: string;
  version: string;
  tier: string;
  catalogVersion: string;
  /** The selected engine per kind. */
  engines: { engine: string; name: string }[];
  /** What the selected text engine can see. */
  devices: { id: string; name: string; totalMib: number; freeMib: number }[];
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

interface Account {
  linked: boolean;
  linking: string | null;
}

interface DirectoryDevice {
  endpointId: string;
  name: string;
  self: boolean;
}

interface EngineRow {
  name: string;
  engine: string;
  build: string;
  root: 'bundle' | 'data';
  gpu: { make: string | null; framework: string };
  installed: boolean;
  status: { state: string; reason?: string };
  installing?: { receivedBytes: number; totalBytes: number };
}

interface EngineSet {
  engines: EngineRow[];
  /** Engine kind -> `<name>@<build>`. */
  selected: Record<string, string>;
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
  const [account, setAccount] = useState<Account>({ linked: false, linking: null });
  const [engines, setEngines] = useState<EngineSet>({ engines: [], selected: {} });
  const [stopped, setStopped] = useState(false);
  const [unreachable, setUnreachable] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [h, m, b, d, g, p, a, e] = await Promise.all([
        get<Host>('/local/host'),
        get<ModelStatus[]>('/control/models'),
        get<{ models: ModelInfo[] }>('/control/bundle'),
        get<Download[]>('/control/downloads'),
        get<string[]>('/local/grants'),
        get<Peer[]>('/local/peers'),
        get<Account>('/local/account'),
        get<EngineSet>('/local/engines'),
      ]);
      setHost(h);
      setModels(m);
      setBundle(b.models);
      setDownloads(d);
      setGrants(g);
      setPeers(p);
      setAccount(a);
      setEngines(e);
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
        <p style={{ color: 'var(--fg2)' }}>
          The inference server was stopped. You can close this window.
        </p>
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

  const setupRunning = downloads.length > 0;
  return setupRunning ? (
    <Onboarding host={host} downloads={downloads} models={models} bundle={bundle} />
  ) : (
    <Dashboard
      host={host}
      models={models}
      bundle={bundle}
      grants={grants}
      peers={peers}
      account={account}
      engines={engines}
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
          Hearthscale downloads its models once. Everything after this runs on your computer,
          fully private.
        </p>
      </div>
      <div style={{ width: 380, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {downloads.map((d) => (
          <ProgressRow
            key={d.modelId}
            label={name(d.modelId)}
            fraction={d.totalBytes ? d.receivedBytes / d.totalBytes : 0}
          />
        ))}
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
  account,
  engines,
  onStop,
}: {
  host: Host;
  models: ModelStatus[];
  bundle: ModelInfo[];
  grants: string[];
  peers: Peer[];
  account: Account;
  engines: EngineSet;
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
          {host.tier} catalogue {host.catalogVersion} · hearthd {host.version}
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
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => post('/control/evict', { id: m.id })}
                  >
                    Stop
                  </Button>
                )}
                {m.state === 'cold' && info(m.id)?.role !== 'image' && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => post('/control/load', { id: m.id })}
                  >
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

      <RuntimeSection engines={engines} />

      <AccountSection account={account} />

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
                {host.devices.length === 0
                  ? 'No device answers the text engine'
                  : host.devices
                      .map((d) => `${d.id} ${d.name} · ${gb(d.totalMib * 1024 * 1024)}`)
                      .join(' · ')}
              </span>
              <Button size="sm" variant="outline" onClick={() => void onStop()}>
                Quit Hearthscale
              </Button>
            </div>
          </div>
        </Card>
      </section>

      <PluginPanels />

      {helpOpen && (
        <Modal title="What this device serves" onClose={() => setHelpOpen(false)} width={500}>
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 20,
              padding: '18px 20px 22px',
              fontSize: 13,
              lineHeight: 1.65,
              color: 'var(--fg2)',
            }}
          >
            <p style={{ margin: 0 }}>
              Your models run on this computer and serve other apps. Nothing leaves your devices.
            </p>
            <div>
              <div style={{ color: 'var(--fg)', fontWeight: 600, marginBottom: 4 }}>
                On this computer
              </div>
              <p style={{ margin: 0 }}>
                Any OpenAI-compatible tool works at{' '}
                <MonoLabel size={11}>http://127.0.0.1:7283/v1</MonoLabel> — chat, images, model
                list. No key, no account, no internet.
              </p>
            </div>
            <div>
              <div style={{ color: 'var(--fg)', fontWeight: 600, marginBottom: 4 }}>
                From your other devices
              </div>
              <p style={{ margin: 0 }}>
                The endpoint id is this device's address and key in one. Enter it in a Hearthscale
                app elsewhere to use these models over an encrypted connection. New devices need
                your approval here; revoke them under Access grants.
              </p>
            </div>
            <p style={{ margin: 0 }}>
              A Hearthscale account will pair your devices automatically — everything here works
              without one.
            </p>
          </div>
        </Modal>
      )}
    </div>
  );
}

/** The engine set: each row's build, root and survey status, the
 *  selection per engine kind, and the optional packs to install. */
function RuntimeSection({ engines }: { engines: EngineSet }) {
  const kinds = [...new Set(engines.engines.map((e) => e.engine))];
  const key = (e: EngineRow) => `${e.name}@${e.build}`;
  return (
    <section>
      <SectionLabel>Runtime</SectionLabel>
      <Card flush>
        {kinds.map((kind) => {
          const rows = engines.engines.filter((e) => e.engine === kind);
          const selected = rows.find((e) => key(e) === engines.selected[kind]);
          const compatible = rows.filter(
            (e) => e.installed && e.status.state === 'compatible' && e !== selected,
          );
          return (
            <div key={kind}>
              {selected && selected.status.state !== 'compatible' && (
                <ListRow>
                  <span style={{ fontSize: 13, color: 'var(--danger)' }}>
                    The selected {kind} engine {selected.name} cannot run here:{' '}
                    {selected.status.state}
                    {selected.status.reason ? ` — ${selected.status.reason}` : ''}.
                    {compatible.length > 0
                      ? ` Compatible: ${compatible.map((e) => e.name).join(', ')}.`
                      : ' No installed engine of this kind is compatible.'}
                  </span>
                </ListRow>
              )}
              {rows.map((e) => (
                <ListRow key={e.name} divided>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: 1 }}>
                    <span style={{ fontSize: 13.5 }}>
                      {e.name}
                      {key(e) === engines.selected[kind] && (
                        <MonoLabel size={10}> selected</MonoLabel>
                      )}
                    </span>
                    <span style={{ fontSize: 12, color: 'var(--fg2)' }}>
                      {e.build} · {e.root === 'bundle' ? 'in the app bundle' : 'in the data folder'}
                      {' · '}
                      {e.installed ? e.status.state : 'not installed'}
                      {e.installed && e.status.reason ? ` — ${e.status.reason}` : ''}
                    </span>
                  </div>
                  {e.installing && (
                    <span style={{ fontSize: 12, color: 'var(--fg2)' }}>
                      {Math.round(
                        (100 * e.installing.receivedBytes) / Math.max(1, e.installing.totalBytes),
                      )}
                      %
                    </span>
                  )}
                  {!e.installed && e.root === 'data' && !e.installing && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => post('/local/engines/install', { name: e.name })}
                    >
                      Install
                    </Button>
                  )}
                  {e.installed && key(e) !== engines.selected[kind] && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => post('/local/engines/select', { engine: kind, name: key(e) })}
                    >
                      Select
                    </Button>
                  )}
                </ListRow>
              ))}
            </div>
          );
        })}
        <ListRow divided>
          <span style={{ fontSize: 13, color: 'var(--fg3)', flex: 1 }}>
            The survey runs at start; run it again after a driver or hardware change.
          </span>
          <Button size="sm" variant="ghost" onClick={() => get('/local/survey')}>
            Survey again
          </Button>
        </ListRow>
      </Card>
    </section>
  );
}

function AccountSection({ account }: { account: Account }) {
  const [devices, setDevices] = useState<DirectoryDevice[] | null>(null);

  useEffect(() => {
    if (!account.linked) {
      setDevices(null);
      return;
    }
    get<{ devices: DirectoryDevice[] }>('/local/directory')
      .then((r) => setDevices(r.devices))
      .catch(() => setDevices(null));
  }, [account.linked]);

  return (
    <section>
      <SectionLabel>Account</SectionLabel>
      <Card flush>
        {!account.linked && !account.linking && (
          <ListRow>
            <span style={{ fontSize: 13, color: 'var(--fg3)', flex: 1 }}>
              Link this device to your Hearthscale account to see it from your other devices without
              having to manually enter the endpoint id.
            </span>
            <Button size="sm" variant="outline" onClick={() => post('/local/link')}>
              Sign in & link
            </Button>
          </ListRow>
        )}
        {!account.linked && account.linking && (
          <ListRow>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1 }}>
              <HearthPulse state="thinking" size={11} />
              <span style={{ fontSize: 13, color: 'var(--fg2)' }}>
                Waiting for approval in your browser…
              </span>
            </div>
          </ListRow>
        )}
        {account.linked && (
          <>
            <ListRow>
              <span style={{ fontSize: 13, flex: 1 }}>Linked to your account</span>
              <Button size="sm" variant="ghost" onClick={() => post('/local/unlink')}>
                Unlink
              </Button>
            </ListRow>
            {(devices ?? [])
              .filter((d) => !d.self)
              .map((d) => (
                <ListRow key={d.endpointId} divided>
                  <span style={{ fontSize: 13, flex: 1 }}>{d.name}</span>
                  <MonoLabel size={10.5}>{shortKey(d.endpointId)}</MonoLabel>
                </ListRow>
              ))}
          </>
        )}
      </Card>
    </section>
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
