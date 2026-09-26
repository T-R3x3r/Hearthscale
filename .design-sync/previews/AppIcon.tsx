import { AppIcon } from '@hearthscale/ui';

// An app's own icon, from a picture out of the app's package, or the app mark while there is none:
// before the picture loads, and for an app whose manifest declares no icon.

const stage: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 18,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};

const picture =
  'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAzMiAzMiI+PHJlY3Qgd2lkdGg9IjMyIiBoZWlnaHQ9IjMyIiByeD0iOCIgZmlsbD0iI2M5NiIvPjwvc3ZnPg==';

/** An app's picture at three sizes, and the mark of an app with none. */
export function Sizes() {
  return (
    <div className="hs-shell" style={stage}>
      <AppIcon src={picture} size={16} />
      <AppIcon src={picture} size={24} />
      <AppIcon src={picture} size={40} />
      <AppIcon src={null} size={24} />
    </div>
  );
}
