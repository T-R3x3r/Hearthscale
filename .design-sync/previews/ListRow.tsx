import { Card, ListRow, StatusDot, Button, RenameIcon, UnpairIcon } from '@hearthscale/ui';

function Device({
  name,
  presence,
  models,
  online,
  divided,
}: {
  name: string;
  presence: string;
  models: string;
  online: boolean;
  divided?: boolean;
}) {
  return (
    <ListRow divided={divided ?? false}>
      <StatusDot on={online} ring={online} />
      <div style={{ flex: 1, minWidth: 180 }}>
        <p style={{ margin: 0, fontSize: 14.5, fontWeight: 600 }}>{name}</p>
        <p style={{ margin: '3px 0 0', fontSize: 12.5, color: 'var(--fg2)' }}>{presence}</p>
      </div>
      <p style={{ margin: 0, flex: 1, fontFamily: 'var(--font-mono)', fontSize: 11.5, color: 'var(--fg2)' }}>
        {models}
      </p>
      <div style={{ display: 'flex', gap: 8 }}>
        <Button size="sm" icon={<RenameIcon />}>
          Rename
        </Button>
        <Button size="sm" icon={<UnpairIcon />}>
          Unpair
        </Button>
      </div>
    </ListRow>
  );
}

/** Three records in one flush card — the divider belongs to the row below. */
export function DeviceList() {
  return (
    <div style={{ maxWidth: 780 }}>
      <Card flush>
        <Device
          name="Mac mini (living room)"
          presence="Online now · Apple M2 Pro · 32 GB"
          models="qwen3-14b-q4_k_m, qwen3-8b-q4_k_m"
          online
        />
        <Device
          name="Studio desktop"
          presence="Last seen 2 days ago · Ryzen 9 7950X · 64 GB"
          models="llama3.1-8b-q5_k_m"
          online={false}
          divided
        />
        <Device
          name="Unnamed device"
          presence="Never connected"
          models="No models yet"
          online={false}
          divided
        />
      </Card>
    </div>
  );
}

/** A single row, no card — how it reads on its own. */
export function Single() {
  return (
    <div style={{ maxWidth: 780 }}>
      <Card flush>
        <Device
          name="Mac mini (living room)"
          presence="Online now · Apple M2 Pro · 32 GB"
          models="qwen3-14b-q4_k_m"
          online
        />
      </Card>
    </div>
  );
}
