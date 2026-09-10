import { BrandMark, BRAND_NAMES, brandOfModel, type Brand } from '@hearthscale/ui';

// A maker's or a service's own logo, square, beside the thing that names it: a model's maker next
// to where it runs, a provider's runtime, a connector's service. Drawn in the maker's colours where
// it publishes them and in the text colour otherwise.

const stage: React.CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 14,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};
const cell: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 8,
  width: 72,
};
const caption: React.CSSProperties = {
  fontFamily: 'var(--font-mono)',
  fontSize: 9.5,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: 'var(--dim)',
  whiteSpace: 'nowrap',
};

/** Every mark the package holds, at the row size. */
export function All() {
  return (
    <div className="hs-shell" style={stage}>
      {(Object.keys(BRAND_NAMES) as Brand[]).map((brand) => (
        <div key={brand} style={cell}>
          <BrandMark brand={brand} size={20} />
          <span style={caption}>{BRAND_NAMES[brand]}</span>
        </div>
      ))}
    </div>
  );
}

/** The mark a model's name resolves to, beside the name, as a picker row draws it. */
export function BesideModelNames() {
  const names = ['Qwen3 4B', 'gemma-3-27b-it', 'gpt-5-mini', 'Llama 3.3 70B', 'deepseek-r1', 'claude-sonnet-5'];
  return (
    <div className="hs-shell" style={{ ...stage, flexDirection: 'column', gap: 10 }}>
      {names.map((name) => {
        const brand = brandOfModel(name);
        return (
          <span key={name} style={{ display: 'flex', alignItems: 'center', gap: 9, fontSize: 12.5 }}>
            {brand && <BrandMark brand={brand} size={14} />}
            {name}
          </span>
        );
      })}
    </div>
  );
}

/** On a plate, as a connector's mark sits in its row. */
export function OnAPlate() {
  return (
    <div className="hs-shell" style={stage}>
      {(['github', 'notion', 'linear', 'gitlab'] as Brand[]).map((brand) => (
        <span
          key={brand}
          style={{
            display: 'grid',
            placeItems: 'center',
            width: 40,
            height: 40,
            borderRadius: 8,
            background: 'var(--hov)',
            boxShadow: 'inset 0 1px 0 var(--glossline), var(--ring)',
            color: 'var(--mut)',
          }}
        >
          <BrandMark brand={brand} size={22} />
        </span>
      ))}
    </div>
  );
}
