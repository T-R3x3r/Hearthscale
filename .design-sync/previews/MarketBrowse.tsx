import { useState } from 'react';
import { MarketBrowse, type MarketFilters } from '@hearthscale/ui';
import type { MarketEntry } from '@hearthscale/contract';

// The store's front as both hosts draw it: the banner, the bar, a
// featured tile and the rows per kind, over three entries of three kinds.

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

const ember: MarketEntry = {
  kind: 'theme',
  id: 'ember',
  name: 'Ember',
  version: '1.0.0',
  description: 'Warm oranges over a dark hearth.',
  payment: 'free',
  author: 'hearthscale',
  homepage: 'https://github.com/hearthscale/ember',
  license: 'MIT',
  url: 'https://github.com/hearthscale/ember/releases/download/1.0.0/ember-1.0.0.zip',
  sha256: '1a2b',
  bytes: 4096,
  icon: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="%23223"/><rect x="14" y="14" width="36" height="36" rx="8" fill="%23ff9d2e"/></svg>',
  screenshots: [],
  readme: 'https://raw.githubusercontent.com/hearthscale/ember/1.0.0/README.md',
  source: { repo: 'hearthscale/ember', publisher: 'hearthscale', firstPublished: '2026-09-01T10:00:00Z' },
  publishedAt: '2026-09-01T10:00:00Z',
  updatedAt: '2026-09-01T10:00:00Z',
  downloads: 412,
  theme: { shape: false, light: true, dark: true, icons: false, font: false },
};

const github: MarketEntry = {
  kind: 'connector',
  id: 'github',
  name: 'GitHub',
  version: '1.0.0',
  api: 7,
  description: 'Repositories, issues, pull requests and the rest of what the GitHub MCP server serves.',
  categories: ['coding'],
  payment: 'free',
  author: 'hearthscale',
  homepage: 'https://github.com/github/github-mcp-server',
  license: 'MIT',
  url: 'https://github.com/hearthscale/github-connector/releases/download/1.0.0/github-1.0.0.zip',
  sha256: '5e6f',
  bytes: 2048,
  icon: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="%23181717"/></svg>',
  screenshots: [],
  readme: 'https://raw.githubusercontent.com/hearthscale/github-connector/1.0.0/README.md',
  source: {
    repo: 'hearthscale/github-connector',
    publisher: 'hearthscale',
    firstPublished: '2026-09-01T10:00:00Z',
  },
  facts: ['mcp:https://api.githubcopilot.com/mcp/x/all'],
  titles: { tools: {}, asks: {} },
  publishedAt: '2026-09-01T10:00:00Z',
  updatedAt: '2026-09-01T10:00:00Z',
  downloads: 3075,
};

const ENTRIES = [notes, ember, github];

const stage: React.CSSProperties = {
  width: '100%',
  padding: 24,
  boxSizing: 'border-box',
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};

/** The browse screen with every filter at rest. */
export function Browse() {
  const [filters, setFilters] = useState<MarketFilters>({
    kind: 'all',
    category: null,
    sort: 'name',
  });
  return (
    <div className="hs-shell" style={stage}>
      <MarketBrowse
        entries={ENTRIES}
        filters={filters}
        onFilters={setFilters}
        onOpen={() => {}}
        bar="sticky"
      />
    </div>
  );
}
