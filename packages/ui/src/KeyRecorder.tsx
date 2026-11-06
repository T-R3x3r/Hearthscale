import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, IconButton } from './Button.js';
import { Kbd } from './Kbd.js';
import { CloseGlyph } from './shell-icons.js';
import { useFloatingTips } from './ShellMenu.js';

/** What the recorder reads from a key press: the combination it makes,
 *  or null while only modifiers are down, the modifiers held, as the
 *  person reads them, and the key as a shortcut alone, where it may be
 *  one. */
interface KeyPressReading {
  combo: string | null;
  held: string;
  alone?: string | null;
}

interface KeyRecorderProps {
  /** The keys in force, as the person reads them; null when none are set. */
  keys: string | null;
  /** Reads a keydown or a keyup while the recorder records. */
  read: (e: KeyboardEvent) => KeyPressReading;
  /** With it, a pointer press this reads as a combination records too. */
  readPointer?: (e: MouseEvent) => string | null;
  /** The keys down together as one shortcut, with how the person reads them;
   *  null where they make none. Without it, only one key stands alone. */
  together?: (keys: string[]) => { keys: string; shown: string } | null;
  onRecord: (combo: string) => void;
  /** Called when the recorder starts to record. */
  onStart?: () => void;
  /** Called when the recorder stops: a combination recorded, Escape, a
   *  press elsewhere, or the recorder gone. */
  onEnd?: () => void;
  /** With it, a Reset press goes back to the default keys. */
  onReset?: () => void;
  /** With it, a remove mark takes the keys away. */
  onRemove?: () => void;
  /** A word of the keys' state before the controls, such as a
   *  `StatusWord`. */
  status?: ReactNode;
  disabled?: boolean;
}

/**
 * A combination of keys the person changes in place: press the keys,
 * press a combination, done. While it records, every keydown belongs to
 * it: modifiers alone show in the pill, the first other key records, and
 * Escape or a press elsewhere cancels. Keys that may stand alone record when
 * they all come up, as they were at their most. The caller reads each key
 * press, so one recorder serves combinations of any shape.
 * @category Settings
 */
export function KeyRecorder({
  keys,
  read,
  readPointer,
  together,
  onRecord,
  onStart,
  onEnd,
  onReset,
  onRemove,
  status,
  disabled,
}: KeyRecorderProps) {
  const [recording, setRecording] = useState(false);
  const [held, setHeld] = useState('');
  const own = useRef<HTMLSpanElement>(null);
  const tips = useFloatingTips();
  const change = tips('change', 'Press to change');
  const remove = tips('remove', 'Remove the shortcut');
  const reading = useRef(read);
  const pointing = useRef(readPointer);
  const joining = useRef(together);
  const recorded = useRef(onRecord);
  const ended = useRef(onEnd);
  reading.current = read;
  pointing.current = readPointer;
  joining.current = together;
  recorded.current = onRecord;
  ended.current = onEnd;

  useEffect(() => {
    if (!recording) return;
    const stop = () => {
      setRecording(false);
      setHeld('');
    };
    /** The keys down, with each one's name alone; null for a key with none. */
    const down = new Map<string, string | null>();
    /** The keys down at their most, once one of them has come up. */
    let most: (string | null)[] | null = null;
    const made = (keys: (string | null)[]) => {
      const named = keys.filter((key) => key !== null);
      if (named.length !== keys.length || named.length === 0) return null;
      return (
        joining.current?.(named) ?? (named.length === 1 ? { keys: named[0]!, shown: '' } : null)
      );
    };
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        stop();
        return;
      }
      const { combo, held: modifiers, alone: single } = reading.current(e);
      if (!combo) {
        // The system sends a left Ctrl ahead of AltGr, which no one pressed.
        if (e.key === 'AltGraph') down.clear();
        down.set(e.code, single ?? null);
        most = null;
        setHeld(made([...down.values()])?.shown || modifiers);
        return;
      }
      stop();
      recorded.current(combo);
    };
    const onUp = (e: KeyboardEvent) => {
      e.preventDefault();
      most ??= [...down.values()];
      down.delete(e.code);
      if (down.size === 0) {
        const chosen = made(most);
        most = null;
        if (chosen) {
          stop();
          recorded.current(chosen.keys);
          return;
        }
      }
      setHeld(reading.current(e).held);
    };
    const onPress = (e: PointerEvent) => {
      const combo = pointing.current?.(e);
      if (combo) {
        // A pointerdown the page refuses sends no mousedown, so the press
        // records and runs nothing it is bound to.
        e.preventDefault();
        stop();
        recorded.current(combo);
      } else if (!own.current?.contains(e.target as Node)) stop();
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onUp, true);
    window.addEventListener('pointerdown', onPress, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onUp, true);
      window.removeEventListener('pointerdown', onPress, true);
      ended.current?.();
    };
  }, [recording]);

  return (
    <span ref={own} className="hs-key-control">
      {!recording && status}
      {onReset && !recording && (
        <Button variant="ghost" disabled={disabled} onClick={onReset}>
          Reset
        </Button>
      )}
      {recording ? (
        <span className="hs-key-record">{held ? <Kbd>{held}</Kbd> : 'Press keys…'}</span>
      ) : (
        <button
          type="button"
          className="hs-key-binding"
          data-set={keys ? 'true' : 'false'}
          disabled={disabled}
          onClick={() => {
            onStart?.();
            setRecording(true);
          }}
          {...change.hover}
        >
          {keys ? <Kbd>{keys}</Kbd> : 'Not set'}
          {change.tip}
        </button>
      )}
      {keys && onRemove && !recording && (
        <span className="hs-key-remove" {...remove.hover}>
          <IconButton
            size="sm"
            aria-label="Remove the shortcut"
            disabled={disabled}
            onClick={onRemove}
          >
            <CloseGlyph size={12} />
          </IconButton>
          {remove.tip}
        </span>
      )}
    </span>
  );
}
