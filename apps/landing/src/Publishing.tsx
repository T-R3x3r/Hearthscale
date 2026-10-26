import { useEffect, useState, type ReactNode } from 'react';
import { CheckGlyph, CloseGlyph, DocsIcon, SchemedImage, TextField } from '@hearthscale/ui';
import type { MarketEntry } from '@hearthscale/contract';
import { api, field } from './api';

/** Publishing, under the account: the publisher's entries, one entry's
 *  dashboard, and the form that lists a repository once. Every fact on a
 *  listing lives in the repository, so nothing here edits one. */

interface Finding {
  section: keyof typeof SECTION;
  level: 'error' | 'warning' | 'pass';
  message: string;
  file?: string;
  line?: number;
}

interface Owned {
  id: string;
  kind: MarketEntry['kind'];
  repo: string;
  sourceRepo: string | null;
  /** The version a verify run is in flight for, null while none is. */
  verifying: string | null;
  state: 'listed' | 'withheld' | 'archived' | 'removed';
  entry: MarketEntry | null;
  createdAt: string;
  updatedAt: string;
  releases: number;
  scan: { version: string; passed: boolean; findings: Finding[]; at: string } | null;
}

const STATE: Record<Owned['state'], string> = {
  listed: 'Listed',
  withheld: 'Not listed yet',
  archived: 'Archived',
  removed: 'Removed',
};

/** A kind as the publisher reads it. */
const KIND: Record<Owned['kind'], string> = {
  app: 'app',
  headless: 'headless app',
  connector: 'connector',
  theme: 'theme',
};

const SECTION = {
  archive: 'The archive',
  manifest: 'The manifest',
  imports: 'The imports',
  code: 'The code',
  network: 'The network',
  pictures: 'The pictures and the text',
  theme: 'The theme',
  source: 'The source',
};

export const when = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });

export function Publishing() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [login, setLogin] = useState<string | null>(null);
  /** Where a publisher installs the App on a source repository; null
   *  where this api offers no verification. */
  const [appInstall, setAppInstall] = useState<string | null>(null);
  const [source, setSource] = useState('');
  const [entries, setEntries] = useState<Owned[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [repo, setRepo] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** What the scan found on each zip of a submitted release, by the id
   *  its name leads with. */
  const [findings, setFindings] = useState<Record<string, Finding[]> | null>(null);

  const refresh = async () => {
    const { ok, data } = await api('/market/mine');
    if (!ok) {
      setSignedIn(false);
      return;
    }
    const mine = data as { login: string | null; entries: Owned[]; appInstall?: string };
    setSignedIn(true);
    setLogin(mine.login);
    setEntries(mine.entries);
    setAppInstall(mine.appInstall ?? null);
  };
  useEffect(() => {
    void refresh();
  }, []);

  const act = async (path: string, body: unknown = {}) => {
    setBusy(true);
    setError(null);
    const { ok, data } = await api(path, body);
    if (!ok) setError(field(data, 'error') ?? 'That did not work.');
    await refresh();
    setBusy(false);
    return { ok, data };
  };

  const list = async () => {
    setFindings(null);
    const { ok, data } = await act('/market/submit', { repo });
    const outcome = data as { ids?: string[]; findings?: Record<string, Finding[]> } | null;
    if (outcome?.findings) setFindings(outcome.findings);
    if (ok && outcome?.ids?.length) {
      setRepo('');
      if (outcome.ids.length === 1) setOpen(outcome.ids[0]!);
    }
  };

  const connectGitHub = async () => {
    setBusy(true);
    const { data } = await api('/auth/link-social', {
      provider: 'github',
      callbackURL: '/account/publishing',
    });
    const url = field(data, 'url');
    if (url) location.href = url;
    else setBusy(false);
  };

  const current = entries.find((e) => e.id === open) ?? null;

  if (signedIn === null) return <section className="site-wrap site-publishing" />;
  if (signedIn === false) {
    return (
      <section className="site-wrap site-publishing">
        <header className="site-publishing-head">
          <h1 className="site-h2">Publishing</h1>
          <p className="site-tier-lead">
            Sign in to list an app, a connector or a theme on the Marketplace.
          </p>
          <a href="/account" className="site-glass-link">
            Sign in
          </a>
        </header>
      </section>
    );
  }

  if (current) {
    const listed = current.entry;
    const version = listed?.version ?? null;
    const grouped = new Map<Finding['section'], Finding[]>();
    for (const f of current.scan?.findings ?? []) {
      grouped.set(f.section, [...(grouped.get(f.section) ?? []), f]);
    }
    return (
      <section className="site-wrap site-publishing">
        <button type="button" className="site-more" onClick={() => setOpen(null)}>
          Your entries
        </button>
        <h1 className="site-h2">{listed?.name ?? current.id}</h1>
        <p className="site-tier-lead">
          {STATE[current.state]}
          {version && `, version ${version}`}, {KIND[current.kind]} from{' '}
          <a href={`https://github.com/${current.repo}`}>{current.repo}</a>
        </p>
        <div className="site-publishing-facts">
          <Fact label="First listed" value={when(current.createdAt)} />
          <Fact label="Latest change" value={when(current.updatedAt)} />
          <Fact label="Releases scanned" value={String(current.releases)} />
          {listed && (
            <Fact
              label="Listing"
              value={
                <a href={`/marketplace/${current.id}`}>hearthscale.com/marketplace/{current.id}</a>
              }
            />
          )}
        </div>
        <div className="site-publishing-actions">
          <button
            type="button"
            className="site-glass-link"
            disabled={busy}
            onClick={() => void act(`/market/${current.id}/check`)}
          >
            Check for new releases
          </button>
          <button
            type="button"
            className="site-glass-link"
            disabled={busy}
            onClick={() => void act(`/market/${current.id}/rescan`)}
          >
            Scan again
          </button>
          {current.state !== 'removed' && (
            <button
              type="button"
              className="site-glass-link"
              disabled={busy}
              onClick={() =>
                void act(
                  `/market/${current.id}/${current.state === 'archived' ? 'unarchive' : 'archive'}`,
                )
              }
            >
              {current.state === 'archived' ? 'Put it back' : 'Archive'}
            </button>
          )}
        </div>
        {error && <p className="site-form-error">{error}</p>}
        {appInstall && (
          <div className="site-publishing-source">
            <h2 className="site-plan-name">Verified source</h2>
            {current.sourceRepo ? (
              <>
                <p className="site-note">
                  Every release is built from{' '}
                  <a href={`https://github.com/${current.sourceRepo}`}>{current.sourceRepo}</a> on
                  GitHub's runner and compared with the asset.
                  {current.verifying && ` A run for ${current.verifying} is in flight.`}
                  {!current.verifying &&
                    listed &&
                    'verified' in listed.source &&
                    listed.source.verified &&
                    ` Verified on ${when(listed.source.verified.at)}.`}
                </p>
                <div className="site-publishing-actions">
                  {current.verifying && (
                    <button
                      type="button"
                      className="site-glass-link"
                      disabled={busy}
                      onClick={() => void act(`/market/${current.id}/verified`)}
                    >
                      Read the outcome
                    </button>
                  )}
                  <button
                    type="button"
                    className="site-glass-link"
                    disabled={busy}
                    onClick={() => void act(`/market/${current.id}/source`, { repo: '' })}
                  >
                    Unlink
                  </button>
                </div>
              </>
            ) : (
              <form
                className="site-signin-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  void act(`/market/${current.id}/source`, { repo: source }).then(({ ok }) => {
                    if (ok) setSource('');
                  });
                }}
              >
                <p className="site-note">
                  Install the <a href={appInstall}>Hearthscale App</a> on the repository that holds
                  this package's source, public or private, then name it here. Every release is then
                  built from it on GitHub's runner and compared with the asset; a match marks the
                  listing Verified.
                </p>
                <TextField
                  label="Source repository"
                  placeholder="owner/name"
                  required
                  value={source}
                  onChange={(event) => setSource(event.target.value)}
                />
                <button type="submit" className="site-glass-link" disabled={busy}>
                  Link it
                </button>
              </form>
            )}
          </div>
        )}
        {current.scan ? (
          <div className="site-publishing-scan">
            <h2 className="site-plan-name">
              {current.scan.version}: {current.scan.passed ? 'listed' : 'not listed'}
            </h2>
            <p className="site-note">Scanned on {when(current.scan.at)}.</p>
            {[...grouped].map(([section, list]) => (
              <div key={section} className="site-publishing-section">
                <h3>{SECTION[section]}</h3>
                <FindingList findings={list} />
              </div>
            ))}
          </div>
        ) : (
          <p className="site-note">No release has been scanned yet.</p>
        )}
      </section>
    );
  }

  return (
    <section className="site-wrap site-publishing">
      <header className="site-publishing-head">
        <h1 className="site-h2">Publishing</h1>
        <p className="site-tier-lead">
          List your apps, connectors and themes from a public GitHub repository that you or your
          organisation owns. Add the repository once, and each new release tagged with the
          manifest's version is picked up within a few minutes.
        </p>
      </header>
      {login === null ? (
        <div className="site-publishing-form site-glass">
          <p className="site-note">
            Connect GitHub to your account, so the Marketplace can tell which repositories are
            yours.
          </p>
          <button type="button" className="site-glass-link" disabled={busy} onClick={connectGitHub}>
            Connect GitHub
          </button>
        </div>
      ) : (
        <form
          className="site-publishing-form site-glass site-signin-form"
          onSubmit={(event) => {
            event.preventDefault();
            void list();
          }}
        >
          <p className="site-note">
            Listing as <strong>{login}</strong>. The repository must hold a release with the zip
            from <code>hearthscale pack</code>, a README, a LICENSE and an icon.
          </p>
          <TextField
            label="Repository"
            placeholder="owner/name, or its address on GitHub"
            required
            value={repo}
            onChange={(event) => setRepo(event.target.value)}
          />
          <label className="site-publishing-agree">
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
            <span>
              I have read the <a href="/docs/developers/publish/policies">developer policies</a>: a
              LICENSE file, no concealed code, no client-side telemetry, no dynamic ads, no
              self-updating code, and every network host disclosed in the manifest.
            </span>
          </label>
          {error && <p className="site-form-error">{error}</p>}
          <button type="submit" className="site-glass-link" disabled={busy || !agreed}>
            List it
          </button>
          {findings &&
            Object.entries(findings).map(([id, list]) => (
              <div key={id} className="site-publishing-section">
                <h3>What the scan found in {id}</h3>
                <FindingList findings={list} />
              </div>
            ))}
        </form>
      )}
      {entries.length > 0 && (
        <div className="site-publishing-list">
          <h2 className="site-plan-name">Your entries</h2>
          {entries.map((e) => {
            const listed = e.entry;
            return (
              <button
                key={e.id}
                type="button"
                className="site-publishing-row site-glass"
                onClick={() => {
                  setError(null);
                  setOpen(e.id);
                }}
              >
                {listed?.icon && <SchemedImage src={listed.icon} alt="" width={36} height={36} />}
                <span className="site-publishing-row-text">
                  <strong>{listed?.name ?? e.id}</strong>
                  <span>
                    {STATE[e.state]}
                    {listed && `, version ${listed.version}`}, {KIND[e.kind]}
                    {e.scan && !e.scan.passed && `. The scan of ${e.scan.version} found errors.`}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

function Fact({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="site-publishing-fact">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function FindingList({ findings }: { findings: Finding[] }) {
  return (
    <ul className="site-publishing-findings">
      {findings.map((f, i) => (
        <li key={i} data-level={f.level}>
          <span className="site-publishing-level">
            {f.level === 'pass' ? (
              <CheckGlyph size={13} />
            ) : f.level === 'error' ? (
              <CloseGlyph size={13} />
            ) : (
              <DocsIcon name="alert-line" size={13} />
            )}
          </span>
          <span>
            {f.file && (
              <code>
                {f.file}
                {f.line ? `:${f.line}` : ''}
              </code>
            )}{' '}
            {f.message}
          </span>
        </li>
      ))}
    </ul>
  );
}
