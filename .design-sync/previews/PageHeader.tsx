import { PageHeader, StatusDot, ChevronDownIcon } from '@hearthscale/ui';

const frame: React.CSSProperties = {
  width: '100%',
  maxWidth: 780,
  background: 'var(--bg)',
  borderRadius: 10,
  overflow: 'hidden',
  border: '1px solid var(--line)',
};

/** A device·model picker is what chat puts beside its title. */
function Picker() {
  return (
    <button
      type="button"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        borderRadius: 'var(--r-sm)',
        border: '1px solid var(--line)',
        background: 'var(--panel)',
        color: 'var(--fg2)',
        padding: '6px 10px',
        fontSize: 12.5,
        whiteSpace: 'nowrap',
        cursor: 'pointer',
      }}
    >
      <StatusDot size={6} />
      Mac mini (living room) · Qwen3 14B
      <ChevronDownIcon size={13} />
    </button>
  );
}

export function Default() {
  return (
    <div style={frame}>
      <PageHeader title="Devices" relayStatus="connected" />
    </div>
  );
}

/** Chat: the picker sits between the title and the relay readout. */
export function WithPicker() {
  return (
    <div style={frame}>
      <PageHeader title="Windows installer signing" relayStatus="connected">
        <Picker />
      </PageHeader>
    </div>
  );
}

/** Degraded relay — the dot goes grey and the words change. */
export function Reconnecting() {
  return (
    <div style={frame}>
      <PageHeader title="New chat" relayStatus="reconnecting">
        <Picker />
      </PageHeader>
    </div>
  );
}

/** With a drawer trigger supplied; the two-stripe button shows below md. */
export function WithSidebarTrigger() {
  return (
    <div style={frame}>
      <PageHeader title="Pair a device" relayStatus="connected" onOpenSidebar={() => {}} />
    </div>
  );
}
