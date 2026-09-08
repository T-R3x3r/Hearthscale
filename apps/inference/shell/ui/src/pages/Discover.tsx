/**
 * Discover: the curated set first, then Hugging Face. The search runs on
 * the keystrokes the user made and on nothing else; a pasted repository
 * URL opens that repository directly. A repository's files are listed with
 * the bytes each pull would write, and a file that publishes no checksum
 * says so instead of offering a download, because its bytes would never be
 * written anyway.
 */
import { useEffect, useState } from 'react';
import {
  InfoRow,
  SettingsButton,
  SettingsSearch,
  SettingsSection,
  SettingsTitle,
  TextField,
} from '@hearthscale/ui';
import type { CatalogModel } from '@hearthscale/contract';
import { get, post } from '../daemon.ts';
import { StateDot } from '../StateDot.tsx';
import { gb, stateLabel, type Found, type Listing } from '../types.ts';

/** The repository a pasted URL or an `owner/name` names, or nothing. */
function repoOf(text: string): string | null {
  const trimmed = text.trim().replace(/^https?:\/\/huggingface\.co\//, '');
  const parts = trimmed.split('/').filter(Boolean);
  if (parts.length < 2 || !/^[\w.-]+$/.test(parts[0]) || !/^[\w.-]+$/.test(parts[1])) return null;
  return `${parts[0]}/${parts[1]}`;
}

export function DiscoverPage({
  models,
  onChanged,
}: {
  models: CatalogModel[];
  onChanged: () => void;
}) {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Found[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [listing, setListing] = useState<Listing | null>(null);
  const [token, setToken] = useState('');
  const [tokenSaved, setTokenSaved] = useState(false);

  // The search follows the typing, and a repository reference opens that
  // repository rather than searching for its name.
  useEffect(() => {
    const text = query.trim();
    if (text.length < 2) {
      setFound(null);
      setFailure(null);
      return;
    }
    const repo = repoOf(text);
    const timer = setTimeout(() => {
      if (repo) {
        setFound(null);
        setOpen(repo);
        return;
      }
      setSearching(true);
      get<Found[]>(`/local/discover?q=${encodeURIComponent(text)}`)
        .then((rows) => {
          setFound(rows);
          setFailure(null);
        })
        .catch(() => setFailure('Hugging Face did not answer that search.'))
        .finally(() => setSearching(false));
    }, 500);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (!open) {
      setListing(null);
      return;
    }
    setListing(null);
    get<Listing>(`/local/discover/${open}`)
      .then(setListing)
      .catch(() => setFailure(`${open} could not be read. A gated repository needs a token.`));
  }, [open]);

  const curated = models.filter((m) => m.curated);

  return (
    <>
      <SettingsTitle title="Discover" />
      <SettingsSearch
        value={query}
        placeholder="Search Hugging Face, or paste a repository link"
        onChange={setQuery}
        style={{ marginBottom: 8 }}
      />
      {failure && <InfoRow title={failure} value={null} />}

      {open && (
        <>
          <SettingsSection
            first
            action={<SettingsButton label="Close" onClick={() => setOpen(null)} />}
          >
            {open}
          </SettingsSection>
          {!listing && !failure && <InfoRow title="Reading the repository…" value={null} />}
          {listing && listing.candidates.length === 0 && (
            <InfoRow
              title="No file in this repository runs on this machine."
              sub={`It publishes ${listing.files} file${listing.files === 1 ? '' : 's'}, and none of them names an engine this machine has.`}
              value={null}
            />
          )}
          {listing?.candidates.map((c) => (
            <InfoRow
              key={c.path}
              title={c.path}
              sub={[
                c.quantization || c.engine,
                gb(c.sizeBytes),
                ...(c.projector ? ['weights and projector'] : []),
                ...(c.verifiable ? [] : ['publishes no checksum, so its bytes are never written']),
              ].join(' · ')}
              value={
                c.verifiable ? (
                  <SettingsButton
                    label="Download"
                    strong
                    onClick={() =>
                      void post('/local/models/pull', {
                        hf: { repo: listing.repo, file: c.path },
                      }).then(async (r) => {
                        if (!r.ok) {
                          const body = await r.json().catch(() => null);
                          setFailure(String(body?.error?.message ?? r.status));
                          return;
                        }
                        onChanged();
                      })
                    }
                  />
                ) : null
              }
            />
          ))}
        </>
      )}

      {!open && found && (
        <>
          <SettingsSection first>
            {searching ? 'Searching…' : `${found.length} repositories`}
          </SettingsSection>
          {found.map((f) => (
            <InfoRow
              key={f.repo}
              title={f.repo}
              sub={`${f.downloads.toLocaleString('en-US')} downloads · ${f.likes} likes${
                f.gated ? ' · gated, needs your Hugging Face token' : ''
              }`}
              value={<SettingsButton label="Files" onClick={() => setOpen(f.repo)} />}
            />
          ))}
        </>
      )}

      {!open && !found && (
        <>
          <SettingsSection first>Chosen for this machine</SettingsSection>
          {curated.map((m) => (
            <InfoRow
              key={m.id}
              title={
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <StateDot state={m.state} />
                  {m.name}
                </span>
              }
              sub={`${m.quantization || m.format} · ${gb(m.sizeBytes)} · ${stateLabel(m)}`}
              value={
                m.state === 'absent' || m.state === 'failed' ? (
                  <SettingsButton
                    label="Download"
                    strong
                    onClick={() =>
                      void post('/local/models/pull', { catalogue: m.id }).then(onChanged)
                    }
                  />
                ) : null
              }
            />
          ))}
        </>
      )}

      <SettingsSection>Hugging Face token</SettingsSection>
      <TextField
        label="Token"
        labelNote="(for gated repositories)"
        type="password"
        value={token}
        onChange={(e) => {
          setToken(e.target.value);
          setTokenSaved(false);
        }}
        hint={
          tokenSaved
            ? 'Saved into this computer’s keychain. Nothing reads it back — it is presented to Hugging Face and to nothing else.'
            : 'Kept in this computer’s keychain and never shown again, here or anywhere.'
        }
      />
      <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 10 }}>
        <SettingsButton
          label="Save the token"
          onClick={() =>
            void post('/local/hf-token', { token }).then((r) => {
              if (!r.ok) return setFailure('The token could not be written to the keychain.');
              setToken('');
              setTokenSaved(true);
            })
          }
        />
      </div>
    </>
  );
}
