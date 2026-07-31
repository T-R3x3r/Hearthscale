import { Avatar, ChevronUpIcon } from '@hearthscale/ui';

const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 14 };

export function Initials() {
  return (
    <div style={row}>
      <Avatar name="Simon Wagenführer" email="simon@hearthscale.com" />
      <Avatar name="Ada Lovelace" email="ada@hearthscale.com" />
      <Avatar name="Kit" email="kit@hearthscale.com" />
    </div>
  );
}

/** No name on the account — initials fall back to the email. */
export function FromEmail() {
  return (
    <div style={row}>
      <Avatar email="simon.wagenfuehrer@gmail.com" />
      <Avatar email="ops@hearthscale.com" />
    </div>
  );
}

/** Where it actually lives: the sidebar's account row. */
export function InAccountRow() {
  return (
    <div
      style={{
        width: 264,
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        height: 38,
        paddingInline: 8,
        borderRadius: 8,
        background: 'var(--side)',
      }}
    >
      <Avatar name="Simon Wagenführer" email="simon.wagenfuehrer@gmail.com" />
      <span
        style={{
          flex: 1,
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          fontSize: 13,
          color: 'var(--fg2)',
        }}
      >
        simon.wagenfuehrer@gmail.com
      </span>
      <ChevronUpIcon stroke="var(--fg3)" />
    </div>
  );
}
