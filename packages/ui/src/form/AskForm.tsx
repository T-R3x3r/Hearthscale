/**
 * The fields of a form card, each drawn by its kind: a text field, with
 * the values it suggests as presses under it; a number field; a switch;
 * one choice or several as the card's answer presses, or as rows with
 * pictures where a choice has one; a list of words from suggestions and
 * the person's own, which a press takes out again; and a list
 * of resources to pick, take out, preview or add from the person's own
 * files and folders. A field's description and a choice's description go
 * in tooltips. A problem shows under its field once the person tried to
 * send the form.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Button, IconButton } from '../Button.js';
import { HelpTip } from '../settings.js';
import { useFloatingTips } from '../ShellMenu.js';
import {
  CheckedGlyph,
  CloseGlyph,
  DocGlyph,
  EyeGlyph,
  FileAddGlyph,
  FolderAddGlyph,
  FolderGlyph,
  ImageGlyph,
  UncheckedGlyph,
} from '../shell-icons.js';
import { TextInput, type TextInputProps } from '../TextInput.js';
import { Toggle } from '../Toggle.js';
import {
  fieldProblem,
  type FormChoice,
  type FormField,
  type FormResource,
  type FormValue,
  type FormValues,
  type OwnResources,
} from './fields.js';

export interface AskFormProps {
  fields: FormField[];
  values: FormValues;
  onChange(values: FormValues): void;
  /** Whether the fields show their problems: once the person tried to
   *  send the form. */
  checked: boolean;
  /** Enter in a one-line field sends the form. */
  onSubmit(): void;
  /** The person's own files or folders for a resource field, picked in
   *  the system's dialog; none when the person cancels. */
  onPickOwn?(own: OwnResources, multiple: boolean): Promise<FormResource[]>;
  /** Opens the details of a resource a field offers. */
  onPreview?(field: string, resource: FormResource): void;
  /** Reads a picture from its `https:` address into a `data:` one,
   *  following no redirect; a form draws no picture from the network
   *  without it. */
  readPicture?(src: string): Promise<string>;
}

const INPUT_VARIANT: Record<string, TextInputProps['variant']> = {
  email: 'email',
  uri: 'url',
  date: 'date',
  'date-time': 'datetime-local',
};

/** @category Chat */
export function AskForm({
  fields,
  values,
  onChange,
  checked,
  onSubmit,
  onPickOwn,
  onPreview,
  readPicture,
}: AskFormProps) {
  /** The resources the person added, by field, so each keeps its name. */
  const [added, setAdded] = useState<Record<string, FormResource[]>>({});
  const set = (name: string, value: FormValue) => onChange({ ...values, [name]: value });
  return (
    <div className="hs-ask-form">
      {fields.map((field) => {
        const value = values[field.name] ?? field.initial;
        const problem = checked ? fieldProblem(field, value) : null;
        return (
          <div
            key={field.name}
            className="hs-ask-field"
            data-kind={field.kind}
            data-problem={problem ? 'true' : undefined}
          >
            <div className="hs-ask-field-head">
              <span className="hs-ask-field-title">{field.title}</span>
              {field.description && <HelpTip text={field.description} />}
              {field.kind === 'boolean' && (
                <span className="hs-ask-field-switch">
                  <Toggle
                    aria-label={field.title}
                    checked={value === true}
                    onChange={(on) => set(field.name, on)}
                  />
                </span>
              )}
            </div>
            <FieldControl
              field={field}
              value={value}
              set={(next) => set(field.name, next)}
              onSubmit={onSubmit}
              added={added[field.name] ?? []}
              onAdd={(more) =>
                setAdded((held) => ({
                  ...held,
                  [field.name]: [...(held[field.name] ?? []), ...more],
                }))
              }
              {...(onPickOwn && { onPickOwn })}
              {...(onPreview && { onPreview })}
              {...(readPicture && { readPicture })}
            />
            {problem && <span className="hs-ask-problem">{problem}</span>}
          </div>
        );
      })}
    </div>
  );
}

function FieldControl({
  field,
  value,
  set,
  onSubmit,
  added,
  onAdd,
  onPickOwn,
  onPreview,
  readPicture,
}: {
  field: FormField;
  value: FormValue;
  set(value: FormValue): void;
  onSubmit(): void;
  added: FormResource[];
  onAdd(resources: FormResource[]): void;
  onPickOwn?: AskFormProps['onPickOwn'];
  onPreview?: AskFormProps['onPreview'];
  readPicture?: AskFormProps['readPicture'];
}) {
  const submitOnEnter = (e: { key: string; preventDefault(): void }) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    onSubmit();
  };
  switch (field.kind) {
    case 'boolean':
      return null;
    case 'text':
      return (
        <>
          <TextInput
            aria-label={field.title}
            variant={
              field.secret ? 'password' : ((field.format && INPUT_VARIANT[field.format]) ?? 'text')
            }
            value={value as string}
            onChange={(e) => set(e.target.value)}
            onKeyDown={submitOnEnter}
          />
          {field.suggestions.length > 0 && (
            <ChoiceChips
              choices={field.suggestions}
              on={(choice) => value === choice}
              onPick={(choice) => set(choice)}
            />
          )}
        </>
      );
    case 'number':
      return (
        <TextInput
          aria-label={field.title}
          variant="number"
          value={value as string}
          {...(field.minimum !== undefined && { min: field.minimum })}
          {...(field.maximum !== undefined && { max: field.maximum })}
          step={field.integer ? 1 : 'any'}
          onChange={(e) => set(e.target.value)}
          onKeyDown={submitOnEnter}
        />
      );
    case 'choice': {
      const pick = (choice: string) => set(value === choice && !field.required ? null : choice);
      return field.choices.some((c) => c.picture) ? (
        <div className="hs-ask-picks">
          {field.choices.map((choice) => (
            <PickRow
              key={choice.value}
              title={choice.title}
              picture={<Picture src={choice.picture} read={readPicture} />}
              selected={value === choice.value}
              {...(choice.description && { tip: choice.description })}
              onPick={() => pick(choice.value)}
            />
          ))}
        </div>
      ) : (
        <ChoiceChips choices={field.choices} on={(choice) => value === choice} onPick={pick} />
      );
    }
    case 'choices': {
      const chosen = value as string[];
      return (
        <ChoiceChips
          choices={field.choices}
          on={(choice) => chosen.includes(choice)}
          onPick={(choice) =>
            set(chosen.includes(choice) ? chosen.filter((c) => c !== choice) : [...chosen, choice])
          }
        />
      );
    }
    case 'words':
      return <Words field={field} chosen={value as string[]} set={set} />;
    case 'resource':
      return (
        <Resources
          field={field}
          chosen={value as string[]}
          set={set}
          added={added}
          onAdd={onAdd}
          {...(onPickOwn && { onPickOwn })}
          {...(onPreview && { onPreview })}
          {...(readPicture && { readPicture })}
        />
      );
  }
}

/** Choices as the card's answer presses, each one that turns its value on
 *  or off, with its description in a tooltip. */
function ChoiceChips({
  choices,
  on,
  onPick,
}: {
  choices: FormChoice[];
  on(value: string): boolean;
  onPick(value: string): void;
}) {
  return (
    <div className="hs-ask-chips">
      {choices.map((choice) => (
        <ChoicePress
          key={choice.value}
          choice={choice}
          selected={on(choice.value)}
          onPick={() => onPick(choice.value)}
        />
      ))}
    </div>
  );
}

function ChoicePress({
  choice,
  selected,
  onPick,
}: {
  choice: FormChoice;
  selected: boolean;
  onPick(): void;
}) {
  const { hover, tip } = useFloatingTips()('choice', choice.description);
  return (
    <button
      type="button"
      className="hs-ask-option hs-hovbox"
      data-sel={selected ? 'true' : undefined}
      aria-pressed={selected}
      onClick={onPick}
      {...hover}
    >
      {choice.title}
      {tip}
    </button>
  );
}

/** A picture of a choice or a resource, or the mark that stands in for
 *  one. A picture from the network draws from the bytes `read` gives, once
 *  they came. */
function Picture({
  src,
  fallback,
  read,
}: {
  src?: string | undefined;
  fallback?: ReactNode;
  read?: AskFormProps['readPicture'] | undefined;
}) {
  const web = src?.startsWith('https:') === true;
  const [drawn, setDrawn] = useState<{ src: string; data: string } | null>(null);
  useEffect(() => {
    if (!src || !web || !read) return;
    let live = true;
    void read(src).then(
      (data) => {
        if (live) setDrawn({ src, data });
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [src, web, read]);
  const shown = web ? (drawn?.src === src ? drawn.data : undefined) : src;
  return (
    <span className="hs-ask-picture">
      {shown ? <img src={shown} alt="" /> : (fallback ?? <ImageGlyph size={16} />)}
    </span>
  );
}

/** One row of a list of choices or resources: its picture, its title, its
 *  description in a tooltip, the mark of whether it is chosen, and the
 *  presses after it. */
function PickRow({
  title,
  picture,
  selected,
  tip,
  onPick,
  children,
}: {
  title: string;
  picture: ReactNode;
  selected?: boolean;
  tip?: string;
  onPick?: () => void;
  children?: ReactNode;
}) {
  const { hover, tip: shown } = useFloatingTips()('pick', tip);
  return (
    <div className="hs-ask-pick" data-sel={selected ? 'true' : undefined}>
      <button
        type="button"
        className="hs-ask-pick-press hs-hovbox"
        aria-pressed={selected}
        disabled={!onPick}
        onClick={onPick}
        {...hover}
      >
        {picture}
        <span className="hs-ask-pick-title">{title}</span>
        {selected !== undefined && (
          <span className="hs-ask-pick-mark">
            {selected ? <CheckedGlyph size={16} /> : <UncheckedGlyph size={16} />}
          </span>
        )}
        {shown}
      </button>
      {children}
    </div>
  );
}

/** A small press with its name in a tooltip. */
function RowPress({
  label,
  onPress,
  children,
}: {
  label: string;
  onPress: () => void;
  children: ReactNode;
}) {
  const { hover, tip } = useFloatingTips()('press', label);
  return (
    <span className="hs-tipwrap" {...hover}>
      <IconButton aria-label={label} size="sm" onClick={onPress}>
        {children}
      </IconButton>
      {tip}
    </span>
  );
}

/** A list of words: the suggestions as chips, and the person's own words
 *  as chips that a press takes out, added from a field. */
function Words({
  field,
  chosen,
  set,
}: {
  field: Extract<FormField, { kind: 'words' }>;
  chosen: string[];
  set(value: string[]): void;
}) {
  const [draft, setDraft] = useState('');
  const own = chosen.filter((word) => !field.suggestions.some((s) => s.value === word));
  const add = () => {
    const word = draft.trim();
    if (!word) return;
    if (!chosen.includes(word)) set([...chosen, word]);
    setDraft('');
  };
  return (
    <>
      <ChoiceChips
        choices={[...field.suggestions, ...own.map((word) => ({ value: word, title: word }))]}
        on={(word) => chosen.includes(word)}
        onPick={(word) =>
          set(chosen.includes(word) ? chosen.filter((c) => c !== word) : [...chosen, word])
        }
      />
      <div className="hs-ask-add">
        <TextInput
          aria-label={`Add to ${field.title}`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            add();
          }}
        />
        <Button size="sm" variant="ghost" disabled={!draft.trim()} onClick={add}>
          Add
        </Button>
      </div>
    </>
  );
}

/** The resources of a field: the server's options and what the person
 *  added. A field that lists every resource until the person takes one
 *  out shows the ones that stay, each with a press that takes it out; any
 *  other shows each with the mark of whether it is chosen. */
function Resources({
  field,
  chosen,
  set,
  added,
  onAdd,
  onPickOwn,
  onPreview,
  readPicture,
}: {
  field: Extract<FormField, { kind: 'resource' }>;
  chosen: string[];
  set(value: string[]): void;
  added: FormResource[];
  onAdd(resources: FormResource[]): void;
  onPickOwn?: AskFormProps['onPickOwn'];
  onPreview?: AskFormProps['onPreview'];
  readPicture?: AskFormProps['readPicture'];
}) {
  const [picking, setPicking] = useState(false);
  const all = [
    ...field.options,
    ...added.filter((a) => !field.options.some((o) => o.uri === a.uri)),
  ];
  const listed = field.implicit ? all.filter((r) => chosen.includes(r.uri)) : all;
  const pictured = all.some((r) => r.picture);
  const toggle = (uri: string) => {
    if (!field.multiple) set(chosen[0] === uri && !field.required ? [] : [uri]);
    else set(chosen.includes(uri) ? chosen.filter((c) => c !== uri) : [...chosen, uri]);
  };
  const own = field.own;
  const pickOwn = async () => {
    if (!own || !onPickOwn) return;
    setPicking(true);
    try {
      const picked = await onPickOwn(own, field.multiple);
      if (picked.length === 0) return;
      onAdd(picked);
      const uris = picked.map((p) => p.uri);
      set(
        field.multiple ? [...chosen.filter((c) => !uris.includes(c)), ...uris] : uris.slice(0, 1),
      );
    } finally {
      setPicking(false);
    }
  };
  const folder = own?.kind === 'directory';
  return (
    <>
      {listed.length > 0 && (
        <div className="hs-ask-picks">
          {listed.map((resource) => (
            <PickRow
              key={resource.uri}
              title={resource.title}
              picture={
                <Picture
                  src={resource.picture}
                  read={readPicture}
                  fallback={
                    pictured && !added.includes(resource) ? (
                      <ImageGlyph size={16} />
                    ) : folder && added.includes(resource) ? (
                      <FolderGlyph size={15} />
                    ) : (
                      <DocGlyph size={14} />
                    )
                  }
                />
              }
              {...(!field.implicit && {
                selected: chosen.includes(resource.uri),
                onPick: () => toggle(resource.uri),
              })}
            >
              {resource.preview && onPreview && (
                <RowPress label="Preview" onPress={() => onPreview(field.name, resource)}>
                  <EyeGlyph size={14} />
                </RowPress>
              )}
              {field.implicit && (
                <RowPress
                  label="Take out"
                  onPress={() => set(chosen.filter((c) => c !== resource.uri))}
                >
                  <CloseGlyph size={12} />
                </RowPress>
              )}
            </PickRow>
          ))}
        </div>
      )}
      {own && onPickOwn && (
        <div className="hs-ask-add">
          <Button
            size="sm"
            variant="ghost"
            disabled={picking}
            icon={folder ? <FolderAddGlyph size={14} /> : <FileAddGlyph size={14} />}
            onClick={() => void pickOwn()}
          >
            {folder
              ? field.multiple
                ? 'Add a folder'
                : 'Choose a folder'
              : field.multiple
                ? 'Add files'
                : 'Choose a file'}
          </Button>
        </div>
      )}
    </>
  );
}
