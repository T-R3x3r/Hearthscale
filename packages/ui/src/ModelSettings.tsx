import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type RefObject,
  type TextareaHTMLAttributes,
} from 'react';
import { SettingsButton } from './settings.js';
import { ChevronDownGlyph } from './shell-icons.js';

/** Navigation inside an inner window. @category Settings */
export function SettingsBreadcrumbs({
  icon,
  items,
}: {
  icon?: ReactNode;
  items: { label: string; onPick?: () => void }[];
}) {
  return (
    <nav className="hs-settings-breadcrumbs" aria-label="Page location">
      {icon}
      {items.map((item, index) => (
        <span className="hs-settings-crumb-item" key={index}>
          {index > 0 && (
            <span className="hs-settings-crumb-divider" aria-hidden="true">
              /
            </span>
          )}
          {item.onPick ? (
            <button type="button" className="hs-hovbox" onClick={item.onPick}>
              {item.label}
            </button>
          ) : (
            <span aria-current={index === items.length - 1 ? 'page' : undefined}>{item.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

/** A native file picker with the shared glass control. @category Settings */
export function SettingsFileInput({
  label,
  hint,
  accept,
  disabled = false,
  onChange,
}: {
  label: string;
  hint?: string;
  accept: string;
  disabled?: boolean;
  onChange: (file: File | null) => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState<string | null>(null);
  return (
    <div className="hs-settings-file" role="group" aria-labelledby={id}>
      <span id={id} className="hs-settings-file-label">
        {label}
      </span>
      <div className="hs-settings-file-control">
        <SettingsButton
          label="Choose a file"
          disabled={disabled}
          onClick={() => input.current?.click()}
        />
        <span>{name ?? 'No file chosen'}</span>
      </div>
      <input
        ref={input}
        type="file"
        hidden
        accept={accept}
        disabled={disabled}
        onChange={(event) => {
          const file = event.target.files?.[0] ?? null;
          setName(file?.name ?? null);
          onChange(file);
        }}
      />
      {hint && <p>{hint}</p>}
    </div>
  );
}

/** Settings categories with arrow-key navigation. @category Settings */
export function SettingsTabs<T extends string>({
  value,
  tabs,
  onPick,
  panelRef,
}: {
  value: T;
  tabs: { value: T; label: string }[];
  onPick: (value: T) => void;
  /** Starts the linked scroll panel at its heading when the category changes. */
  panelRef?: RefObject<HTMLElement | null>;
}) {
  useLayoutEffect(() => {
    if (panelRef?.current) panelRef.current.scrollTop = 0;
  }, [value, panelRef]);
  return (
    <div className="hs-settings-tabs" role="tablist" aria-label="Settings category">
      {tabs.map((tab, index) => (
        <button
          key={tab.value}
          type="button"
          className={
            value === tab.value ? 'hs-glassbtn hs-hovink hs-inktext' : 'hs-hovbox-ink hs-inkmut'
          }
          role="tab"
          aria-selected={value === tab.value}
          tabIndex={value === tab.value ? 0 : -1}
          onClick={() => onPick(tab.value)}
          onKeyDown={(event) => {
            const next =
              event.key === 'ArrowRight'
                ? (index + 1) % tabs.length
                : event.key === 'ArrowLeft'
                  ? (index + tabs.length - 1) % tabs.length
                  : event.key === 'Home'
                    ? 0
                    : event.key === 'End'
                      ? tabs.length - 1
                      : null;
            if (next === null) return;
            event.preventDefault();
            onPick(tabs[next]!.value);
            (
              event.currentTarget.parentElement?.children[next] as HTMLButtonElement | undefined
            )?.focus();
          }}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

/** A compact input aligned with a settings row. @category Settings */
export function SettingsInput({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  const input = useRef<HTMLInputElement>(null);
  const field = (
    <input
      {...props}
      ref={input}
      className={`hs-in hs-settings-input${className ? ` ${className}` : ''}`}
    />
  );
  if (props.type !== 'number') return field;
  const label = props['aria-label'] ?? 'value';
  const step = (direction: number) => {
    const element = input.current;
    if (!element || props.disabled || props.readOnly) return;
    element.focus({ preventScroll: true });
    if (props.step === 'any') {
      const value = Math.min(
        Number(props.max ?? Infinity),
        Math.max(Number(props.min ?? -Infinity), (Number(element.value) || 0) + direction),
      );
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        element,
        String(value),
      );
    } else if (direction > 0) element.stepUp();
    else element.stepDown();
    element.dispatchEvent(new Event('input', { bubbles: true }));
  };
  return (
    <span className="hs-settings-number">
      {field}
      <span className="hs-settings-number-steps">
        <button
          type="button"
          className="hs-hovbox-ink hs-inkmut"
          aria-label={`Increase ${label}`}
          disabled={props.disabled || props.readOnly}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => step(1)}
        >
          <ChevronDownGlyph size={10} />
        </button>
        <button
          type="button"
          className="hs-hovbox-ink hs-inkmut"
          aria-label={`Decrease ${label}`}
          disabled={props.disabled || props.readOnly}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => step(-1)}
        >
          <ChevronDownGlyph size={10} />
        </button>
      </span>
    </span>
  );
}

/** A labelled multiline model setting. @category Settings */
export function SettingsTextArea({
  label,
  hint,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: string }) {
  const generated = useId();
  const id = props.id ?? generated;
  return (
    <div className="hs-settings-textarea">
      <label htmlFor={id}>{label}</label>
      {hint && <p>{hint}</p>}
      <textarea {...props} id={id} className="hs-in" />
    </div>
  );
}

/** A library row with actions revealed by hover or keyboard focus. @category Settings */
export function ModelLibraryRow({
  name,
  mark,
  facts,
  status,
  actions,
  error,
}: {
  name: string;
  mark: ReactNode;
  facts: ReactNode;
  status?: ReactNode;
  actions: ReactNode;
  error?: string;
}) {
  return (
    <div className="hs-model-library-row">
      <span className="hs-model-library-mark">{mark}</span>
      <div className="hs-model-library-label">
        <div className="hs-model-library-name">{name}</div>
        <div className="hs-model-library-facts">{facts}</div>
        {error && (
          <div className="hs-model-error" role="alert">
            {error}
          </div>
        )}
      </div>
      {status && <span className="hs-model-library-status">{status}</span>}
      <div className="hs-model-library-actions">{actions}</div>
    </div>
  );
}

/** A generated model preview with native playback controls. @category Settings */
export function ModelMediaOutput({
  kind,
  source,
  label,
}: {
  kind: 'image' | 'audio';
  source: string;
  label: string;
}) {
  return (
    <div className="hs-model-media-output">
      {kind === 'image' ? (
        <img src={source} alt={label} />
      ) : (
        <audio src={source} controls aria-label={label} />
      )}
      <a
        href={source}
        download={kind === 'image' ? 'hearthscale-image.png' : 'hearthscale-audio.wav'}
      >
        Save {kind === 'image' ? 'image' : 'audio'}
      </a>
    </div>
  );
}

/** A runtime family with adjacent hardware and build pickers. @category Settings */
export function ModelRuntimeRow({
  name,
  detail,
  status,
  headerAction,
  controls,
  actions,
}: {
  name: string;
  detail: string;
  status?: ReactNode;
  headerAction?: ReactNode;
  controls: { label: string; content: ReactNode }[];
  actions?: ReactNode;
}) {
  return (
    <section className="hs-model-runtime-row" aria-label={name}>
      <div className="hs-model-runtime-header">
        <div className="hs-model-runtime-label">
          <h3>{name}</h3>
          <span>{detail}</span>
        </div>
        <div className="hs-model-runtime-summary">
          {status && <span className="hs-model-runtime-status">{status}</span>}
          {headerAction}
        </div>
      </div>
      <div className="hs-model-runtime-controls">
        {controls.map((control) => (
          <div className="hs-model-runtime-control" key={control.label}>
            <span>{control.label}</span>
            {control.content}
          </div>
        ))}
      </div>
      {actions && <div className="hs-model-runtime-actions">{actions}</div>}
    </section>
  );
}
