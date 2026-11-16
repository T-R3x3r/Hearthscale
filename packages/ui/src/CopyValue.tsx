import { CopyButton } from './CopyButton.js';

/**
 * A value in machine text with the press that copies it, at a row's end.
 * `shown` stands in for a value the page does not show, such as a token.
 * @category Actions
 */
export function CopyValue({
  value,
  shown,
  label,
}: {
  value: string;
  shown?: string;
  label: string;
}) {
  return (
    <span className="hs-copy-value">
      <span className="hs-mono">{shown ?? value}</span>
      <CopyButton text={value} label={label} />
    </span>
  );
}
