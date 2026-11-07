import { MarketDetail, hotkeyWords } from '@hearthscale/ui';
import type { MarketEntry } from '@hearthscale/contract';

// One entry's page as both hosts draw it: the banner with the host's
// install control, the facts, the README and the information table.

const notes: MarketEntry = {
  kind: 'app',
  id: 'notes',
  name: 'Notes',
  version: '1.2.0',
  api: 1,
  description: 'Keeps a daily note and answers questions about it.',
  categories: ['notes', 'writing'],
  payment: 'free',
  author: 'Jane Developer',
  homepage: 'https://github.com/jane/hearthscale-notes',
  license: 'MIT',
  url: 'https://github.com/jane/hearthscale-notes/releases/download/1.2.0/notes-1.2.0.zip',
  sha256: '8f3c',
  bytes: 184320,
  icon: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="%23ff9d2e"/><circle cx="32" cy="32" r="14" fill="%231a1a1a"/></svg>',
  screenshots: [],
  readme: 'https://raw.githubusercontent.com/jane/hearthscale-notes/1.2.0/README.md',
  source: { repo: 'jane/hearthscale-notes', publisher: 'jane', firstPublished: '2026-08-20T10:00:00Z' },
  facts: ['network:api.example.com', 'tool:add_note:mutating::', 'tool:search_notes:::', 'uses:sessions'],
  titles: { tools: { add_note: 'Add a note', search_notes: 'Search notes' }, asks: {} },
  publishedAt: '2026-08-20T10:00:00Z',
  updatedAt: '2026-09-18T10:00:00Z',
  featured: true,
  downloads: 1284,
  rating: { average: 4.6, count: 23 },
};

const stage: React.CSSProperties = {
  width: '100%',
  padding: 24,
  boxSizing: 'border-box',
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};

/** One app's page, with a glass install button standing in for the host's. */
export function Detail() {
  return (
    <div className="hs-shell" style={stage}>
      <MarketDetail
        entry={notes}
        entries={[notes]}
        install={<span className="hs-glassbtn">Install</span>}
        keysOf={hotkeyWords}
        readme={'# Notes\n\nKeeps a daily note and answers questions about it.'}
        onOpen={() => {}}
      />
    </div>
  );
}
