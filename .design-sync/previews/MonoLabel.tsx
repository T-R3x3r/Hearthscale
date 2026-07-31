import { MonoLabel, StatusDot } from '@hearthscale/ui';

const stack: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'flex-start' };

/** How it reads at its real call sites. */
export function InPlace() {
  return (
    <div style={stack}>
      <MonoLabel>Appearance</MonoLabel>
      <MonoLabel>Device · model</MonoLabel>
      <MonoLabel>Online · 2 models</MonoLabel>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <StatusDot size={6} />
        <MonoLabel>Relay connected</MonoLabel>
      </div>
    </div>
  );
}

export function Sizes() {
  return (
    <div style={stack}>
      <MonoLabel size={10}>Recent</MonoLabel>
      <MonoLabel size={10.5} tracking={0.1}>
        TypeScript
      </MonoLabel>
      <MonoLabel size={11} tracking={0.14}>
        Personal use is free
      </MonoLabel>
    </div>
  );
}
