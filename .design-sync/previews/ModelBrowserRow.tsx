import {
  BrainGlyph,
  BrandMark,
  EyeGlyph,
  HammerGlyph,
  ModelBrowserRow,
  ModelTile,
} from '@hearthscale/ui';

// One model in the Server dashboard's browser list. The status slot carries the capability marks,
// the facts line names the author, the parameter count and the age.

const stage: React.CSSProperties = {
  width: 400,
  padding: '6px 0',
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};

function tile(brand: 'qwen' | 'meta' | 'mistral') {
  return (
    <ModelTile size={40} style={{ background: '#fff', color: '#111' }}>
      <BrandMark brand={brand} size={23} />
    </ModelTile>
  );
}

function marks(vision: boolean, tools: boolean, reasoning: boolean) {
  return (
    <span className="hs-model-capabilities">
      {vision && (
        <span className="hs-model-capability">
          <EyeGlyph size={13} />
        </span>
      )}
      {tools && (
        <span className="hs-model-capability">
          <HammerGlyph size={13} />
        </span>
      )}
      {reasoning && (
        <span className="hs-model-capability">
          <BrainGlyph size={13} />
        </span>
      )}
    </span>
  );
}

/** A list of three, the middle one picked. */
export function List() {
  return (
    <div className="hs-shell" style={stage}>
      <ModelBrowserRow
        selected={false}
        onPick={() => {}}
        tile={tile('qwen')}
        name="Qwen3-8B"
        status={marks(false, true, true)}
        summary="A dense 8B model with a thinking mode that can be switched off per request."
        facts="Qwen · 8B · 3 weeks ago"
      />
      <ModelBrowserRow
        selected
        onPick={() => {}}
        tile={tile('meta')}
        name="Llama-3.2-11B-Vision-Instruct"
        status={marks(true, true, false)}
        summary="Meta's image-and-text model tuned for instructions."
        facts="meta-llama · 11B · 5 months ago"
      />
      <ModelBrowserRow
        selected={false}
        onPick={() => {}}
        tile={tile('mistral')}
        name="Mistral-Small-3.1-24B-Instruct"
        status={marks(true, true, false)}
        facts="mistralai · 24B · 2 months ago"
      />
    </div>
  );
}

/** A row with no summary, and one with no capability marks. */
export function Sparse() {
  return (
    <div className="hs-shell" style={stage}>
      <ModelBrowserRow
        selected={false}
        onPick={() => {}}
        tile={
          <ModelTile size={40} style={{ background: '#fff', color: '#111', fontWeight: 600 }}>
            T
          </ModelTile>
        }
        name="TinyLlama-1.1B-Chat"
        facts="TinyLlama · 1B · 1 year ago"
      />
      <ModelBrowserRow
        selected={false}
        onPick={() => {}}
        tile={tile('qwen')}
        name="Qwen2.5-Coder-7B"
        summary="A code model that completes, edits and explains."
        facts="Qwen · 7B · 8 months ago"
      />
    </div>
  );
}
