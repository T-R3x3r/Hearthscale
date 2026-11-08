import { Fragment, type ReactNode } from 'react';
import { useFloatingTips } from './ShellMenu.js';
import { FolderGlyph } from './shell-icons.js';

export function FolderPicker({
  path,
  detail,
  label,
  tip,
  disabled,
  onPress,
}: {
  path: string;
  detail?: ReactNode;
  label: string;
  tip?: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const { hover, tip: shown } = useFloatingTips()('folder', tip);
  return (
    <>
      <button
        type="button"
        className="hs-glassbtn hs-inktext hs-hovink hs-installer-folder"
        aria-label={label}
        disabled={disabled}
        onClick={onPress}
        {...hover}
      >
        <span className="hs-installer-slot">
          <FolderGlyph size={16} />
        </span>
        <span className="hs-installer-label">
          {path.split(/(?<=[\\/])/).map((part, i) => (
            <Fragment key={i}>
              {part}
              <wbr />
            </Fragment>
          ))}
        </span>
        {detail !== undefined && <span className="hs-installer-detail">{detail}</span>}
      </button>
      {shown}
    </>
  );
}
