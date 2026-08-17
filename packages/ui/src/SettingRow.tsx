import type { ReactNode } from 'react';

export interface SettingRowProps {
  title: string;
  /** One line saying what the setting actually does. Never omit it. */
  detail: string;
  /** The control, normally a `<Toggle>`. */
  children?: ReactNode;
  /**
   * A designed-but-unbuilt setting. The whole row dims to 45% and stops
   * responding — the product's honest way of showing planned surface.
   */
  comingSoon?: boolean;
}

/**
 * One line of a settings panel: title, detail, control. Rows are separated by
 * a hairline above, so a group needs no wrapper card.
 * @category Forms
 */
export function SettingRow({ title, detail, children, comingSoon = false }: SettingRowProps) {
  return (
    <div
      className={[
        'hs-setting-row',
        'flex items-center gap-3 border-t py-3.5',
        comingSoon ? 'opacity-45 select-none' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={{ borderColor: 'var(--line)' }}
      {...(comingSoon ? { 'aria-disabled': true, title: 'Coming soon' } : {})}
    >
      <div className="flex-1">
        <p className="m-0 text-[13.5px] font-medium">{title}</p>
        <p className="mt-[3px] mb-0 text-[12.5px]" style={{ color: 'var(--fg2)' }}>
          {detail}
        </p>
      </div>
      {children}
    </div>
  );
}
