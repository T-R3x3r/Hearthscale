import { ModeChip, SettingsTitle } from '@hearthscale/ui';
import { applyAppearance, useAppearance } from '../../../appearance.tsx';

export function AppearancePage() {
  const appearance = useAppearance();
  const themes = window.hearthscale.listThemes();
  const isLight = (appearance.theme?.base ?? appearance.scheme) === 'light';

  return (
    <>
      <SettingsTitle
        title="Appearance"
        sub="Mode and themes — a theme restyles the whole shell by swapping token values."
      />
      <div
        className="hs-setrow"
        data-row="mode"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          padding: '13px 2px',
          borderBottom: '1px solid var(--line)',
        }}
      >
        <span style={{ flex: 1, fontSize: 13.5, color: 'var(--text)' }}>Mode</span>
        <div style={{ display: 'flex', gap: 8 }}>
          <ModeChip
            label="Dark"
            selected={!isLight}
            onClick={() => applyAppearance('dark', appearance.theme?.name ?? null)}
          />
          <ModeChip
            label="Light"
            selected={isLight}
            onClick={() => applyAppearance('light', appearance.theme?.name ?? null)}
          />
        </div>
      </div>
      <div
        className="hs-setrow"
        data-row="theme"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          padding: '13px 2px',
          borderBottom: '1px solid var(--line)',
        }}
      >
        <span style={{ flex: 1, fontSize: 13.5, color: 'var(--text)' }}>Theme</span>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <ModeChip
            label="Hearthscale"
            selected={!appearance.theme}
            onClick={() => applyAppearance(isLight ? 'light' : 'dark', null)}
          />
          {themes.map((t) => (
            <ModeChip
              key={t}
              label={t}
              selected={appearance.theme?.name === t}
              onClick={() => applyAppearance(isLight ? 'light' : 'dark', t)}
            />
          ))}
        </div>
      </div>
    </>
  );
}
