import { WebSearchCard } from '@hearthscale/ui';

// A web search and what it read: the query, then each source as a round
// favicon mark that spreads into real links on hover.

const stage: React.CSSProperties = { width: 520 };

/** The usual shape: a query and a handful of sources behind the answer. */
export function WithSources() {
  return (
    <div style={stage}>
      <WebSearchCard
        query="EU AI Act obligations for open-weight models"
        sources={[
          {
            host: 'eur-lex.europa.eu',
            url: 'https://eur-lex.europa.eu/eli/reg/2024/1689/oj',
            title: 'Regulation (EU) 2024/1689',
          },
          {
            host: 'en.wikipedia.org',
            url: 'https://en.wikipedia.org/wiki/Artificial_Intelligence_Act',
            title: 'Artificial Intelligence Act',
          },
          {
            host: 'digital-strategy.ec.europa.eu',
            url: 'https://digital-strategy.ec.europa.eu/en/policies/regulatory-framework-ai',
            title: 'Regulatory framework for AI',
          },
          {
            host: 'iapp.org',
            url: 'https://iapp.org/resources/article/eu-ai-act-timeline/',
            title: 'EU AI Act implementation timeline',
          },
        ]}
      />
    </div>
  );
}

/** Past six sources the rest fold into a +N with the hosts in its tooltip. */
export function ManySources() {
  return (
    <div style={stage}>
      <WebSearchCard
        query="best practices for archiving family photo libraries"
        sources={[
          { host: 'support.apple.com', url: 'https://support.apple.com/photos', title: 'Photos help' },
          { host: 'wirecutter.com', url: 'https://wirecutter.com/photo-backup', title: 'Photo backup guide' },
          { host: 'reddit.com', url: 'https://reddit.com/r/datahoarder', title: 'r/DataHoarder' },
          { host: 'backblaze.com', url: 'https://backblaze.com/blog', title: 'Backblaze blog' },
          { host: 'loc.gov', url: 'https://loc.gov/preservation/digital', title: 'Personal digital archiving' },
          { host: 'petapixel.com', url: 'https://petapixel.com', title: 'PetaPixel' },
          { host: 'archive.org', url: 'https://archive.org', title: 'Internet Archive' },
          { host: 'nytimes.com', url: 'https://nytimes.com/photo-storage', title: 'How to store photos' },
          { host: 'ars.technica.com', url: 'https://arstechnica.com', title: 'Ars Technica' },
        ]}
      />
    </div>
  );
}

/** The search is still out — no sources exist yet. */
export function Running() {
  return (
    <div style={stage}>
      <WebSearchCard query="ferry schedule Piraeus to Naxos late September" sources={[]} running />
    </div>
  );
}

/** The search failed — and the card says the answer owes nothing to the web. */
export function Failed() {
  return (
    <div style={stage}>
      <WebSearchCard query="current TSA rules for lithium batteries" sources={[]} failed />
    </div>
  );
}
