import {
  BrandMark,
  InfoRow,
  ModelBrowser,
  ModelBrowserRow,
  ModelHeader,
  ModelStat,
  ModelTile,
  SettingsSection,
} from '@hearthscale/ui';

// The two-pane browser of the Server dashboard's Explore page: the list on the left, the picked
// model's detail on the right. The stage fixes a height so both panes scroll inside the card.

const stage: React.CSSProperties = {
  display: 'flex',
  width: '100%',
  height: 420,
  borderRadius: 12,
  overflow: 'hidden',
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};

function tile(brand: 'qwen' | 'meta' | 'mistral', size: number) {
  return (
    <ModelTile size={size} style={{ background: '#fff', color: '#111' }}>
      <BrandMark brand={brand} size={Math.round(size * 0.58)} />
    </ModelTile>
  );
}

/** A search result list with the middle model picked and its detail open. */
export function Explore() {
  return (
    <div className="hs-shell" style={stage}>
      <ModelBrowser
        list={
          <>
            <div className="hs-model-browser-toolbar">
              <span className="hs-model-browser-count">3 repositories</span>
            </div>
            <ModelBrowserRow
              selected={false}
              onPick={() => {}}
              tile={tile('qwen', 40)}
              name="Qwen3-8B"
              summary="A dense 8B model with a thinking mode that can be switched off per request."
              facts="Qwen · 8B · 3 weeks ago"
            />
            <ModelBrowserRow
              selected
              onPick={() => {}}
              tile={tile('meta', 40)}
              name="Llama-3.2-11B-Vision-Instruct"
              summary="Meta's image-and-text model tuned for instructions."
              facts="meta-llama · 11B · 5 months ago"
            />
            <ModelBrowserRow
              selected={false}
              onPick={() => {}}
              tile={tile('mistral', 40)}
              name="Mistral-Small-3.1-24B-Instruct"
              facts="mistralai · 24B · 2 months ago"
            />
          </>
        }
        detail={
          <>
            <ModelHeader
              tile={tile('meta', 56)}
              name="Llama-3.2-11B-Vision-Instruct"
              sub="meta-llama/Llama-3.2-11B-Vision-Instruct"
            />
            <div className="hs-model-stats">
              <ModelStat>1.2M downloads</ModelStat>
              <ModelStat>1.4K likes</ModelStat>
              <ModelStat>Updated 5 months ago</ModelStat>
            </div>
            <SettingsSection>Download options</SettingsSection>
            <InfoRow title="Q4_K_M" sub="6.4 GB · fits this machine's memory" value={null} />
            <InfoRow title="Q8_0" sub="11.8 GB · fits this machine's memory" value={null} />
            <InfoRow title="F16" sub="22.1 GB · larger than this machine's memory" value={null} />
          </>
        }
      />
    </div>
  );
}
