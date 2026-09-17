import { BrandMark, GoGlyph, ModelHeader, ModelStat, ModelTile, SettingsButton } from '@hearthscale/ui';

// The heading of the detail pane on the Server dashboard's Explore page: the large tile, the
// model's name, its repository and the one action that opens it on Hugging Face.

const stage: React.CSSProperties = {
  width: 560,
  padding: '22px 32px',
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};

/** The heading with its action. */
export function WithAction() {
  return (
    <div className="hs-shell" style={stage}>
      <ModelHeader
        tile={
          <ModelTile size={56} style={{ background: '#fff', color: '#111' }}>
            <BrandMark brand="qwen" size={32} />
          </ModelTile>
        }
        name="Qwen3-8B"
        sub="Qwen/Qwen3-8B"
        action={
          <SettingsButton label="Open on Hugging Face" icon={<GoGlyph size={13} />} onClick={() => {}} />
        }
      />
    </div>
  );
}

/** The heading followed by its stat line, as the detail pane composes them. */
export function WithStats() {
  return (
    <div className="hs-shell" style={stage}>
      <ModelHeader
        tile={
          <ModelTile size={56} style={{ background: '#fff', color: '#111' }}>
            <BrandMark brand="meta" size={32} />
          </ModelTile>
        }
        name="Llama-3.2-11B-Vision-Instruct"
        sub="meta-llama/Llama-3.2-11B-Vision-Instruct"
      />
      <div className="hs-model-stats">
        <ModelStat>1.2M downloads</ModelStat>
        <ModelStat>1.4K likes</ModelStat>
        <ModelStat>Updated 5 months ago</ModelStat>
        <ModelStat>Gated · needs your token</ModelStat>
      </div>
    </div>
  );
}
