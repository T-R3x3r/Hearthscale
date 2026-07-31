import {
  IconButton,
  CopyIcon,
  RegenerateIcon,
  EditIcon,
  MenuIcon,
  SendIcon,
  StopIcon,
  OverflowIcon,
} from '@hearthscale/ui';

const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 6 };

/** The transcript's action strip under a finished reply. */
export function TranscriptActions() {
  return (
    <div style={row}>
      <IconButton aria-label="Copy" title="Copy">
        <CopyIcon size={15} />
      </IconButton>
      <IconButton aria-label="Regenerate" title="Regenerate">
        <RegenerateIcon size={15} />
      </IconButton>
      <IconButton aria-label="Edit prompt" title="Edit prompt">
        <EditIcon size={15} />
      </IconButton>
    </div>
  );
}

export function Variants() {
  return (
    <div style={{ ...row, gap: 12 }}>
      <IconButton aria-label="Open sidebar" variant="ghost">
        <MenuIcon size={18} />
      </IconButton>
      <IconButton aria-label="Stop generation" size="lg" variant="bordered">
        <StopIcon />
      </IconButton>
      <IconButton aria-label="Send message" size="lg" variant="gold">
        <SendIcon size={17} />
      </IconButton>
    </div>
  );
}

export function Sizes() {
  return (
    <div style={{ ...row, gap: 12 }}>
      <IconButton aria-label="More" size="sm">
        <OverflowIcon />
      </IconButton>
      <IconButton aria-label="Copy" size="md">
        <CopyIcon size={15} />
      </IconButton>
      <IconButton aria-label="Send message" size="lg" variant="gold">
        <SendIcon size={17} />
      </IconButton>
    </div>
  );
}

export function Disabled() {
  return (
    <div style={row}>
      <IconButton aria-label="Regenerate" disabled>
        <RegenerateIcon size={15} />
      </IconButton>
      <IconButton aria-label="Send message" size="lg" variant="gold" disabled>
        <SendIcon size={17} />
      </IconButton>
    </div>
  );
}
