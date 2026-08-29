/**
 * Settings: a large glass modal over the whole app — no scrim, the sheet's
 * frost is the separation. A nav column (core pages, then one page per
 * plugin) beside full-width content rows. Clicking outside dismisses.
 */
import { useState, type ReactNode } from 'react';
import type { TierBundle } from '@hearthscale/contract';
import type { PluginEntry } from '@hearthscale/harness';
import {
  CloseGlyph,
  GearGlyph,
  KeyboardGlyph,
  Mark,
  PackageGlyph,
  PaletteGlyph,
  PlugGlyph,
  SearchGlyph,
} from '@hearthscale/ui';
import { getSettingsTabs, setPluginEnabled } from '../plugins.tsx';

type PageId = string;

const CORE_PAGES: { id: PageId; name: string; icon: ReactNode }[] = [
  { id: 'general', name: 'General', icon: <GearGlyph size={14} /> },
  { id: 'appearance', name: 'Appearance', icon: <PaletteGlyph size={14} /> },
  { id: 'keys', name: 'Keybindings', icon: <KeyboardGlyph size={14} /> },
  { id: 'providers', name: 'Providers', icon: <PackageGlyph size={14} /> },
  { id: 'integrations', name: 'Integrations', icon: <PlugGlyph size={14} /> },
];

const KEY_ROWS = [
  { a: 'Toggle sidebar', k: 'Ctrl+B' },
  { a: 'Toggle panel', k: 'Ctrl+.' },
  { a: 'New browser tab', k: 'Ctrl+T' },
  { a: 'Open file', k: 'Ctrl+P' },
  { a: 'Send message', k: 'Enter' },
  { a: 'New line', k: 'Shift+Enter' },
];

function readTogs(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem('shell:toggles') ?? '{}') as Record<string, boolean>;
  } catch {
    return {};
  }
}

const TOG_DEFAULTS: Record<string, boolean> = {
  launch: false,
  minimized: false,
  updates: true,
  telemetry: false,
};

export function SettingsModal({
  plugins,
  bundle,
  initialPage,
  onClose,
  onPluginsChanged,
}: {
  plugins: PluginEntry[];
  bundle: TierBundle | null;
  /** The page the modal opens on; the plugin menu names a plugin's own. */
  initialPage?: PageId;
  onClose: () => void;
  onPluginsChanged: () => void;
}) {
  const [page, setPage] = useState<PageId>(initialPage ?? 'general');
  const [togs, setTogs] = useState<Record<string, boolean>>(readTogs);
  const [consentFor, setConsentFor] = useState<PluginEntry | null>(null);

  const flip = (k: string) => {
    const next = { ...togs, [k]: !(togs[k] ?? TOG_DEFAULTS[k] ?? false) };
    setTogs(next);
    localStorage.setItem('shell:toggles', JSON.stringify(next));
  };

  const appearance = window.hearthscale.appearance;
  const themes = window.hearthscale.listThemes();
  const isLight = (appearance.theme?.base ?? appearance.scheme) === 'light';
  const applyAppearance = (scheme: 'dark' | 'light', theme: string | null) => {
    window.hearthscale.setAppearance({ scheme, theme });
    location.reload();
  };

  const toggle = async (entry: PluginEntry, enabled: boolean) => {
    if (enabled && disclosureLines(entry).length > 0) {
      setConsentFor(entry);
      return;
    }
    await setPluginEnabled(entry.manifest.id, enabled);
    onPluginsChanged();
  };

  const cloudProviders = [
    ...new Set(
      (bundle?.models ?? [])
        .filter((m) => m.location === 'cloud')
        .map((m) => m.id.split(':')[1]?.split('/')[0] ?? 'provider'),
    ),
  ];
  const localCount = (bundle?.models ?? []).filter((m) => !m.location).length;

  const plugin = plugins.find((p) => `p-${p.manifest.id}` === page) ?? null;
  const pluginTabs = plugin ? getSettingsTabs().filter((t) => t.pluginId === plugin.manifest.id) : [];

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 60,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '56px 0 44px',
        boxSizing: 'border-box',
      }}
    >
      <div
        className="hs-menu"
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'relative',
          width: '62%',
          minWidth: 760,
          maxWidth: 1180,
          aspectRatio: '3/2',
          maxHeight: '100%',
          borderRadius: 12,
          background: 'var(--tipbg)',
          backdropFilter: 'blur(24px) saturate(1.4)',
          WebkitBackdropFilter: 'blur(24px) saturate(1.4)',
          border: '1px solid var(--tipline)',
          boxShadow: 'inset 0 1px 0 var(--glossline),0 18px 48px rgba(0,0,0,.25)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: 0,
            left: '9%',
            right: '9%',
            height: 1,
            background: 'linear-gradient(90deg,transparent,var(--glimmer) 50%,transparent)',
            pointerEvents: 'none',
            zIndex: 2,
          }}
        />
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 9,
            height: 46,
            flex: 'none',
            padding: '0 10px 0 16px',
            borderBottom: '1px solid var(--tipline)',
          }}
        >
          <span style={{ display: 'grid', placeItems: 'center', width: 20, height: 20, color: 'var(--text)' }}>
            <GearGlyph size={17} />
          </span>
          <span style={{ fontSize: 14.5, fontWeight: 620, color: 'var(--text)' }}>Settings</span>
          <span style={{ flex: 1 }} />
          <span
            onClick={onClose}
            title="Close"
            className="hs-hovbox-ink"
            style={{
              display: 'grid',
              placeItems: 'center',
              width: 28,
              height: 28,
              borderRadius: 6,
              color: 'var(--dim)',
              cursor: 'pointer',
            }}
          >
            <CloseGlyph size={11} />
          </span>
        </div>

        <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
          <div
            className="hs-scroll"
            style={{
              width: 192,
              flex: 'none',
              padding: '18px 10px 18px 14px',
              borderRight: '1px solid var(--tipline)',
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
              overflow: 'hidden auto',
            }}
          >
            <span
              className="hs-url"
              style={{
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                height: 30,
                padding: '0 10px',
                borderRadius: 8,
                border: '1px solid var(--tipline)',
                margin: '0 4px 10px 0',
                flex: 'none',
                boxSizing: 'border-box',
              }}
            >
              <span className="hs-urlgo" style={{ display: 'grid', placeItems: 'center', width: 12, height: 12, color: 'var(--dim)', flex: 'none' }}>
                <SearchGlyph size={12} />
              </span>
              <input
                className="hs-in hs-urlin"
                placeholder="Search"
                style={{
                  flex: 1,
                  minWidth: 0,
                  border: 'none',
                  outline: 'none',
                  background: 'transparent',
                  fontFamily: 'var(--font-app)',
                  fontSize: 12,
                  color: 'var(--text)',
                }}
              />
              <span className="hs-urlph hs-ph-icon">Search</span>
            </span>
            <span style={{ padding: '0 10px 5px', fontSize: 12, fontWeight: 620, color: 'var(--text)' }}>
              Settings
            </span>
            {CORE_PAGES.map((p) => (
              <NavRow key={p.id} icon={p.icon} name={p.name} selected={page === p.id} onClick={() => setPage(p.id)} />
            ))}
            <span style={{ padding: '10px 10px 5px', fontSize: 12, fontWeight: 620, color: 'var(--text)' }}>
              Plugins
            </span>
            <NavRow
              icon={<Mark width={14} height={11} />}
              name="Chat"
              selected={page === 'p-chat'}
              onClick={() => setPage('p-chat')}
            />
            {plugins.map((p) => (
              <NavRow
                key={p.manifest.id}
                icon={<PlugGlyph size={14} />}
                name={p.manifest.name}
                selected={page === `p-${p.manifest.id}`}
                onClick={() => setPage(`p-${p.manifest.id}`)}
              />
            ))}
          </div>

          <div className="hs-scroll" style={{ flex: 1, minWidth: 0, overflow: 'hidden auto', padding: '30px 40px 36px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {page === 'general' && (
                <>
                  <PageTitle title="General" sub="Behavior of the desktop client." />
                  <ToggleRow n="Launch at startup" d="Start Hearthscale when you log in" on={togs.launch ?? TOG_DEFAULTS.launch} onFlip={() => flip('launch')} />
                  <ToggleRow n="Start minimized" d="Open in the tray without a window" on={togs.minimized ?? TOG_DEFAULTS.minimized} onFlip={() => flip('minimized')} />
                  <ToggleRow n="Automatic updates" d="Install updates in the background" on={togs.updates ?? TOG_DEFAULTS.updates} onFlip={() => flip('updates')} />
                  <ToggleRow n="Share anonymous usage data" d="Never includes chat content" on={togs.telemetry ?? TOG_DEFAULTS.telemetry} onFlip={() => flip('telemetry')} />
                </>
              )}

              {page === 'appearance' && (
                <>
                  <PageTitle
                    title="Appearance"
                    sub="Mode and theme plugins — a theme restyles the whole shell by swapping token values."
                  />
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '13px 2px', borderBottom: '1px solid var(--tipline)' }}>
                    <span style={{ flex: 1, fontSize: 13.5, color: 'var(--text)' }}>Mode</span>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <ModeChip label="Dark" selected={!isLight} onClick={() => applyAppearance('dark', appearance.theme?.name ?? null)} />
                      <ModeChip label="Light" selected={isLight} onClick={() => applyAppearance('light', appearance.theme?.name ?? null)} />
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '13px 2px', borderBottom: '1px solid var(--tipline)' }}>
                    <span style={{ flex: 1, fontSize: 13.5, color: 'var(--text)' }}>Theme</span>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      <ModeChip
                        label="Hearthscale"
                        selected={!appearance.theme}
                        onClick={() => applyAppearance(isLight ? 'light' : 'dark', null)}
                      />
                      {themes.map((t) => (
                        <ModeChip
                          key={t}
                          label={t}
                          selected={appearance.theme?.name === t}
                          onClick={() => applyAppearance(isLight ? 'light' : 'dark', t)}
                        />
                      ))}
                      <span
                        style={{
                          padding: '7px 14px',
                          borderRadius: 8,
                          border: '1px dashed var(--cardb)',
                          fontSize: 12.5,
                          color: 'var(--dim)',
                          cursor: 'pointer',
                        }}
                      >
                        + community theme
                      </span>
                    </div>
                  </div>
                </>
              )}

              {page === 'keys' && (
                <>
                  <PageTitle title="Keybindings" sub="Shortcuts across the shell. Plugins can register their own." />
                  {KEY_ROWS.map((k) => (
                    <div key={k.a} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 2px', borderBottom: '1px solid var(--tipline)' }}>
                      <span style={{ flex: 1, fontSize: 13.5, color: 'var(--text)' }}>{k.a}</span>
                      <span style={{ padding: '2px 7px', borderRadius: 6, background: 'var(--hov)', fontSize: 11.5, color: 'var(--mut)', flex: 'none' }}>
                        {k.k}
                      </span>
                    </div>
                  ))}
                </>
              )}

              {page === 'providers' && (
                <>
                  <PageTitle title="Providers" sub="Where models come from — local runtime and installed provider plugins." />
                  <InfoRow
                    n="This device"
                    d="Local runtime — models run on your hardware"
                    s={bundle ? `${localCount} model${localCount === 1 ? '' : 's'} installed` : 'Not reachable'}
                  />
                  {cloudProviders.map((p) => (
                    <InfoRow key={p} n={p} d="Cloud models in the picker" s="Connected" />
                  ))}
                </>
              )}

              {page === 'integrations' && (
                <>
                  <PageTitle title="Integrations" sub="Accounts and services plugins can use." />
                  <p style={{ fontSize: 13, color: 'var(--mut)' }}>
                    Nothing here yet — integrations arrive with the plugins that use them.
                  </p>
                </>
              )}

              {page === 'p-chat' && (
                <>
                  <PageTitle title="Chat" sub="The built-in chat plugin." />
                  <p style={{ fontSize: 13, color: 'var(--mut)' }}>Chat exposes no settings yet.</p>
                </>
              )}

              {plugin && (
                <>
                  <PageTitle title={plugin.manifest.name} sub={plugin.manifest.description ?? 'Settings this plugin exposes.'} />
                  <ToggleRow
                    n="Enabled"
                    d={`Version ${plugin.manifest.version}`}
                    on={plugin.enabled}
                    onFlip={() => void toggle(plugin, !plugin.enabled)}
                  />
                  {pluginTabs.map((tab) => (
                    <div key={tab.title} style={{ padding: '13px 2px', borderBottom: '1px solid var(--tipline)' }}>
                      <tab.component />
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {consentFor && (
        <div
          onClick={(e) => {
            e.stopPropagation();
            setConsentFor(null);
          }}
          style={{ position: 'fixed', inset: 0, zIndex: 70, display: 'grid', placeItems: 'center' }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 440,
              maxWidth: 'calc(100% - 48px)',
              borderRadius: 12,
              background: 'var(--tipbg)',
              backdropFilter: 'blur(24px) saturate(1.4)',
              WebkitBackdropFilter: 'blur(24px) saturate(1.4)',
              border: '1px solid var(--tipline)',
              boxShadow: 'inset 0 1px 0 var(--glossline),0 18px 48px rgba(0,0,0,.25)',
              padding: '16px 18px 18px',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <span style={{ fontSize: 14, fontWeight: 620, color: 'var(--text)' }}>
              Enable {consentFor.manifest.name}?
            </span>
            <span style={{ fontSize: 12.5, color: 'var(--mut)' }}>This plugin declares:</span>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: 'var(--text)', display: 'flex', flexDirection: 'column', gap: 4 }}>
              {disclosureLines(consentFor).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
              <span
                className="hs-glassbtn"
                onClick={() => setConsentFor(null)}
                style={{ padding: '5px 14px', borderRadius: 8, fontSize: 12.5, color: 'var(--text)', cursor: 'pointer', userSelect: 'none' }}
              >
                Cancel
              </span>
              <span
                onClick={() => {
                  const entry = consentFor;
                  setConsentFor(null);
                  void setPluginEnabled(entry.manifest.id, true).then(onPluginsChanged);
                }}
                style={{
                  padding: '5px 16px',
                  borderRadius: 8,
                  fontSize: 12.5,
                  fontWeight: 600,
                  color: '#241505',
                  cursor: 'pointer',
                  userSelect: 'none',
                  background:
                    'radial-gradient(95% 130% at 50% 96%,#fff3c4 0%,#ffd77e 22%,#ffab38 48%,#ef8409 72%,#cf6404 100%)',
                  boxShadow:
                    'inset 0 0 0 1px rgba(255,255,255,.22),inset 0 1.5px 0 rgba(255,255,255,.6),0 2px 8px rgba(240,138,18,.35)',
                }}
              >
                Enable
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function disclosureLines(entry: PluginEntry): string[] {
  const m = entry.manifest;
  const gb = (bytes: number) => `${(bytes / 1e9).toFixed(1)} GB`;
  return [
    ...(m.disclosures?.network ?? []).map((n) => `Talks to the network: ${n}`),
    ...(m.disclosures?.filesOutsideDataRoot ?? []).map((f) => `Touches files: ${f}`),
    ...(m.models ?? []).map((model) => `Downloads a model: ${model.id} (${gb(model.bytes)})`),
    ...(m.providers ?? []).map((p) => `Offers a cloud model provider: ${p.baseUrl}`),
  ];
}

function NavRow({
  icon,
  name,
  selected,
  onClick,
}: {
  icon: ReactNode;
  name: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <div
      className="hs-mitem hs-hovbox-ink"
      data-sel={selected ? 'true' : 'false'}
      onClick={onClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        height: 31,
        padding: '0 10px',
        borderRadius: 6,
        fontSize: 13.5,
        color: 'var(--mut)',
        cursor: 'pointer',
        userSelect: 'none',
        flex: 'none',
      }}
    >
      <span style={{ display: 'grid', placeItems: 'center', width: 14, height: 14, flex: 'none' }}>{icon}</span>
      {name}
    </div>
  );
}

function PageTitle({ title, sub }: { title: string; sub: string }) {
  return (
    <>
      <span style={{ fontSize: 18, fontWeight: 620, color: 'var(--text)' }}>{title}</span>
      <span style={{ fontSize: 13, color: 'var(--mut)', marginBottom: 14 }}>{sub}</span>
    </>
  );
}

function ToggleRow({ n, d, on, onFlip }: { n: string; d: string; on: boolean; onFlip: () => void }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '13px 2px', borderBottom: '1px solid var(--tipline)' }}>
      <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontSize: 13.5, color: 'var(--text)' }}>{n}</span>
        <span style={{ fontSize: 12, color: 'var(--mut)' }}>{d}</span>
      </span>
      <span className="hs-tog" data-on={on ? 'true' : 'false'} onClick={onFlip}>
        <i />
      </span>
    </div>
  );
}

function ModeChip({ label, selected, onClick }: { label: string; selected: boolean; onClick: () => void }) {
  return (
    <span
      onClick={onClick}
      style={{
        padding: '7px 14px',
        borderRadius: 8,
        background: selected ? 'var(--hov)' : undefined,
        border: `1px solid ${selected ? 'var(--accent)' : 'var(--cardb)'}`,
        fontSize: 12.5,
        fontWeight: selected ? 600 : undefined,
        color: selected ? 'var(--text)' : 'var(--mut)',
        cursor: 'pointer',
        userSelect: 'none',
      }}
    >
      {label}
    </span>
  );
}

function InfoRow({ n, d, s }: { n: string; d: string; s: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '13px 2px', borderBottom: '1px solid var(--tipline)' }}>
      <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontSize: 13.5, color: 'var(--text)' }}>{n}</span>
        <span style={{ fontSize: 12, color: 'var(--mut)' }}>{d}</span>
      </span>
      <span style={{ fontSize: 12, color: 'var(--mut)' }}>{s}</span>
    </div>
  );
}
