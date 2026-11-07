import {
  useId,
  useRef,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react';
import { SettingsButton } from './settings.js';
import { ChevronDownGlyph } from './shell-icons.js';
import { ModelDetails } from './ModelBrowser.js';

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
  // The native step changes the value without an input event, which is
  // the event React's onChange listens for.
  const step = (direction: number) => {
    const element = input.current;
    if (!element || props.disabled || props.readOnly) return;
    element.focus({ preventScroll: true });
    if (direction > 0) element.stepUp();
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
  kind: 'image' | 'audio' | 'video';
  source: string;
  label: string;
}) {
  return (
    <div className="hs-model-media-output">
      {kind === 'image' ? (
        <img src={source} alt={label} />
      ) : kind === 'video' ? (
        <video src={source} controls aria-label={label} />
      ) : (
        <audio src={source} controls aria-label={label} />
      )}
      <a href={source} download={MEDIA_FILES[kind]}>
        Save {kind}
      </a>
    </div>
  );
}

/** The name a preview's media saves under, by its kind. */
const MEDIA_FILES = {
  image: 'hearthscale-image.png',
  audio: 'hearthscale-audio.wav',
  video: 'hearthscale-video.webm',
};

/** A runtime's identity, supported tasks and formats, and build controls. @category Settings */
export function ModelRuntimeRow({
  name,
  facts,
  status,
  headerAction,
  controls,
  actions,
  footer,
}: {
  name: string;
  facts: { label: string; values: string[] }[];
  status?: ReactNode;
  headerAction?: ReactNode;
  controls: { label: string; content: ReactNode }[];
  actions?: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <section className="hs-model-runtime-row" aria-label={name}>
      <div className="hs-model-runtime-header">
        <div className="hs-model-runtime-label">
          <h3>{name}</h3>
        </div>
        <div className="hs-model-runtime-summary">
          {status && <span className="hs-model-runtime-status">{status}</span>}
          {headerAction}
        </div>
      </div>
      <ModelDetails variant="compact" facts={facts} />
      <div className="hs-model-runtime-controls">
        {controls.map((control) => (
          <div className="hs-model-runtime-control" key={control.label}>
            <span>{control.label}</span>
            {control.content}
          </div>
        ))}
      </div>
      {actions && <div className="hs-model-runtime-actions">{actions}</div>}
      {footer}
    </section>
  );
}
