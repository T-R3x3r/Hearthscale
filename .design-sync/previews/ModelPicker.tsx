import type { ModelCard, ProviderSummary } from '@hearthscale/contract';
import { ModelPicker } from '@hearthscale/ui';

// The models an app runs, in the inner window's header: one trigger per kind, with the model's
// publisher mark and its name. A press opens the picker with the providers on a rail.

const stage: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'flex-end',
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
};

const provider: ProviderSummary = {
  id: 'hearthd',
  kind: 'hearthd',
  label: 'This computer',
  location: 'local',
  status: 'ready',
  checkedAt: 0,
  removable: false,
  hasKey: false,
};

const card = (
  id: string,
  label: string,
  publisher: string,
  kind: ModelCard['kind'] = 'chat',
): ModelCard => ({
  id,
  kind,
  provider: 'hearthd',
  label,
  location: 'local',
  state: 'ready',
  identity: { publisher, repository: null },
});

const bonsai = card('hearthd/bonsai', 'Ternary Bonsai 27B', 'PrismML');
const qwen = card('hearthd/qwen', 'Qwen3.5 35B A3B', 'Qwen');
const music = card('hearthd/music', 'MiniMax Music3', 'MiniMax', 'music');

/** A chat app on the daemon's own choice, and a music model chosen by hand. */
export function Header() {
  return (
    <div className="hs-shell" style={stage}>
      <ModelPicker
        providers={[provider]}
        kinds={[
          {
            kind: 'chat',
            current: { card: bonsai, automatic: true },
            automatic: bonsai,
            cards: [bonsai, qwen],
          },
          {
            kind: 'music',
            current: { card: music, automatic: false },
            automatic: music,
            cards: [music],
          },
        ]}
        onPick={() => undefined}
      />
    </div>
  );
}

/** Words in place of a model while the Server starts. */
export function Starting() {
  return (
    <div className="hs-shell" style={stage}>
      <ModelPicker
        providers={[provider]}
        waiting="Starting the Server…"
        kinds={[
          {
            kind: 'chat',
            current: { card: null, reason: 'The Server is starting' },
            automatic: null,
            cards: [],
          },
        ]}
        onPick={() => undefined}
      />
    </div>
  );
}
