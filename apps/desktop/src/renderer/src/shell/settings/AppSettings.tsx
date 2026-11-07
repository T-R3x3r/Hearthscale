/**
 * An app's own settings on its page: the groups its manifest lays out,
 * or one group in the schema's order, each setting drawn by its type. A
 * change is saved at once through the platform, which checks it against
 * the schema and tells the app; a refused change shows its words and the
 * value goes back. A button runs the app's tool, after a question where the
 * manifest states one: a result that names a view opens that view in a modal
 * over the settings, and any other answer shows in the button's tip for a few
 * seconds. A setting whose values only the computer knows
 * asks the app's tool for them each time the pointer or the focus reaches it,
 * so a device just connected is there.
 */
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import type { AppRecord, SettingValue, SettingValues } from '@hearthscale/contract';
import {
  InfoRow,
  ListSettingRow,
  SettingControls,
  SettingsActions,
  SettingsButton,
  SettingsCard,
  SettingsInput,
  SettingsNote,
  SettingsSection,
  SettingsSelect,
  SettingsTextArea,
  ShellConfirm,
  ToggleRow,
  TrashGlyph,
  useFloatingTips,
} from '@hearthscale/ui';
import { client } from '../../platform.ts';
import { usePlatformEvent } from '../../events.ts';
import { useShell } from '../context.ts';
import { settingChanged } from '../telemetry.ts';
import { problemWords } from '../words.ts';
import { pageTab } from '../workspace/model.ts';

type Declared = NonNullable<AppRecord['manifest']['settings']>;
type Schema = Declared['schema']['properties'][string];
type Item = NonNullable<Declared['layout']>[number]['items'][number];
type Confirm = NonNullable<Extract<Item, { kind: 'tool' }>['confirm']>;

/** How long the answer of a press shows once the pointer has left the button. */
const ANSWER_MS = 5000;

export function AppSettings({ app, declared }: { app: AppRecord; declared: Declared }) {
  const id = app.id;
  const [values, setValues] = useState<SettingValues | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const read = useCallback(() => {
    void client.apps.settings(id).then(setValues, (e) => setNotice(problemWords(e)));
  }, [id]);
  useEffect(read, [read]);
  usePlatformEvent(['settings.changed'], read);

  /** Saves one setting; answers whether the platform took it. */
  const set = async (name: string, value: SettingValue): Promise<boolean> => {
    setNotice(null);
    try {
      setValues(await client.apps.setSettings(id, { [name]: value }));
      settingChanged({ setting: 'app_setting' });
      return true;
    } catch (e) {
      setNotice(problemWords(e));
      return false;
    }
  };

  const properties = declared.schema.properties;
  const groups = declared.layout ?? [
    {
      title: 'Settings',
      items: Object.keys(properties).map((property): Item => ({ kind: 'property', property })),
    },
  ];
  if (!values) return notice ? <SettingsNote tone="bad">{notice}</SettingsNote> : null;
  return (
    <>
      {groups.map((group) => (
        <div key={group.title}>
          <SettingsSection>{group.title}</SettingsSection>
          <SettingsCard>
            {group.items.map((item) =>
              item.kind === 'property' ? (
                (!item.when || values[item.when.property] === item.when.is) && (
                  <Setting
                    key={item.property}
                    app={id}
                    name={item.property}
                    schema={properties[item.property]!}
                    value={values[item.property]!}
                    action={
                      item.action && (
                        <ToolButton
                          app={id}
                          tool={item.action.tool}
                          title={item.action.title}
                          confirm={item.action.confirm}
                        />
                      )
                    }
                    onSet={(value) => set(item.property, value)}
                  />
                )
              ) : (
                <SettingsActions key={item.tool}>
                  <ToolButton app={id} tool={item.tool} title={item.title} confirm={item.confirm} />
                </SettingsActions>
              ),
            )}
          </SettingsCard>
        </div>
      ))}
      {notice && <SettingsNote tone="bad">{notice}</SettingsNote>}
    </>
  );
}

/** The picker of a setting whose values the app's tool lists. A saved value
 *  the list no longer holds, such as a device taken away, stays in view. The
 *  answer of the last read alone counts, for the reads overlap. */
function AskedSelect({
  app,
  setting,
  title,
  value,
  onSet,
}: {
  app: string;
  setting: string;
  title: string;
  value: string;
  onSet: (value: string) => void;
}) {
  const [options, setOptions] = useState<{ value: string; label: string }[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const lastRead = useRef(0);
  const read = useCallback(() => {
    lastRead.current += 1;
    const asked = lastRead.current;
    void client.apps.settingOptions(app, setting).then(
      (answer) => {
        if (asked !== lastRead.current) return;
        const listed = (
          answer.structured as { options?: { value: string; label: string }[] } | undefined
        )?.options;
        setOptions(listed ?? []);
        setProblem(listed ? null : `${title} lists nothing.`);
      },
      (e) => {
        if (asked === lastRead.current) setProblem(problemWords(e));
      },
    );
  }, [app, setting, title]);
  useEffect(read, [read]);
  const tips = useFloatingTips();
  const why = tips('why', problem ?? undefined);
  const held = options?.some((option) => option.value === value) ?? false;
  return (
    <span
      className="hs-tipwrap"
      {...why.hover}
      onPointerEnter={read}
      onFocus={(e) => {
        why.hover.onFocus(e);
        read();
      }}
    >
      <SettingsSelect
        label={title}
        value={value}
        disabled={options === null}
        options={[
          ...(held ? [] : [{ value, label: 'Not available', disabled: true }]),
          ...(options ?? []),
        ]}
        onPick={onSet}
      />
      {why.tip}
    </span>
  );
}

/** One setting's row, by its type: a switch, a picker of the values it
 *  allows or its app lists, or a field, with the button its layout names
 *  beside it. */
function Setting({
  app,
  name,
  schema,
  value,
  action,
  onSet,
}: {
  app: string;
  name: string;
  schema: Schema;
  value: SettingValue;
  action: ReactNode;
  onSet: (value: SettingValue) => Promise<boolean>;
}) {
  const help = schema.description ? { help: schema.description } : {};
  if (schema.type === 'boolean') {
    return (
      <ToggleRow
        id={name}
        title={schema.title}
        {...help}
        actions={action}
        on={value === true}
        onFlip={() => void onSet(value !== true)}
      />
    );
  }
  if (schema.type === 'array') {
    return (
      <ListSettingRow
        id={name}
        title={schema.title}
        {...help}
        {...(schema.placeholder && { placeholder: schema.placeholder })}
        entries={value as string[]}
        removeWord="Remove"
        onChange={(entries) => void onSet(entries)}
      />
    );
  }
  if (schema.type === 'string' && schema.multiline) {
    return <LongField name={name} schema={schema} value={String(value)} onSet={onSet} />;
  }
  const control =
    schema.type === 'string' && schema.optionsFrom ? (
      <AskedSelect
        app={app}
        setting={name}
        title={schema.title}
        value={String(value)}
        onSet={(option) => void onSet(option)}
      />
    ) : schema.type === 'string' && schema.enum ? (
      <SettingsSelect
        label={schema.title}
        value={String(value)}
        options={schema.enum.map((option) => ({ value: option, label: option }))}
        onPick={(option) => void onSet(option)}
      />
    ) : (
      <Field schema={schema} value={value} onSet={onSet} />
    );
  return (
    <InfoRow
      id={name}
      title={schema.title}
      {...help}
      value={
        action ? (
          <SettingControls>
            {action}
            {control}
          </SettingControls>
        ) : (
          control
        )
      }
    />
  );
}

/** A field of several lines that saves what it holds when it loses the focus. */
function LongField({
  name,
  schema,
  value,
  onSet,
}: {
  name: string;
  schema: Extract<Schema, { type: 'string' }>;
  value: string;
  onSet: (value: SettingValue) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <SettingsTextArea
      data-row={name}
      label={schema.title}
      value={draft}
      {...(schema.placeholder && { placeholder: schema.placeholder })}
      {...(schema.maxLength !== undefined && { maxLength: schema.maxLength })}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== value) {
          void onSet(draft).then((taken) => {
            if (!taken) setDraft(value);
          });
        }
      }}
    />
  );
}

/** A field that saves what it holds when it loses the focus or takes
 *  Enter; Escape puts the saved value back. */
function Field({
  schema,
  value,
  onSet,
}: {
  schema: Exclude<Schema, { type: 'boolean' | 'array' }>;
  value: SettingValue;
  onSet: (value: SettingValue) => Promise<boolean>;
}) {
  const saved = String(value);
  const [draft, setDraft] = useState(saved);
  useEffect(() => setDraft(saved), [saved]);
  const number = schema.type === 'number' || schema.type === 'integer';
  const commit = () => {
    if (draft === saved) return;
    const next = number ? Number(draft) : draft;
    if (number && (draft.trim() === '' || !Number.isFinite(next))) {
      setDraft(saved);
      return;
    }
    void onSet(next).then((taken) => {
      if (!taken) setDraft(saved);
    });
  };
  const range =
    schema.type === 'number' || schema.type === 'integer'
      ? {
          ...(schema.minimum !== undefined && { min: schema.minimum }),
          ...(schema.maximum !== undefined && { max: schema.maximum }),
          step: schema.multipleOf ?? (schema.type === 'integer' ? 1 : 'any'),
        }
      : {};
  return (
    <SettingsInput
      aria-label={schema.title}
      type={number ? 'number' : 'text'}
      {...range}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
        if (e.key === 'Escape') {
          e.preventDefault();
          setDraft(saved);
        }
      }}
    />
  );
}

/** A button of the app's settings: it runs the app's tool. A result that
 *  names a view shows in that view, in a modal over the settings; the
 *  words of any other, or why it failed, show in its tip. */
function ToolButton({
  app,
  tool,
  title,
  confirm,
}: {
  app: string;
  tool: string;
  title: string;
  confirm: Confirm | undefined;
}) {
  const { modals, workspace } = useShell();
  const [answer, setAnswer] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const place = useRef<HTMLSpanElement>(null);
  const { hover, tip, show, hide } = useFloatingTips('bottom')('answer', answer);
  const tell = (words: string) => {
    setAnswer(words);
    const anchor = place.current;
    if (!anchor) return;
    show(anchor);
    if (!anchor.matches(':hover')) setTimeout(hide, ANSWER_MS);
  };
  const run = () => {
    setBusy(true);
    client.apps
      .settingsTool(app, tool)
      .then(
        (result) => {
          const settings = pageTab(workspace.state, 'settings');
          if (result.view && settings) {
            setAnswer(undefined);
            modals.open(settings.id, {
              app: result.view.app,
              view: result.view.id,
              arguments: {},
              result: {
                content: result.content,
                ...(result.structured && { structured: result.structured }),
                isError: false,
              },
            });
            return;
          }
          tell(
            result.content.flatMap((part) => (part.kind === 'text' ? [part.text] : [])).join('\n'),
          );
        },
        (e) => tell(problemWords(e)),
      )
      .finally(() => setBusy(false));
  };
  return (
    <>
      <span ref={place} {...hover}>
        <SettingsButton
          label={title}
          disabled={busy}
          {...(confirm && { danger: true, icon: <TrashGlyph size={13} /> })}
          onClick={confirm ? () => setAsking(true) : run}
        />
        {tip}
      </span>
      {asking && confirm && (
        <ShellConfirm
          title={confirm.title}
          body={confirm.body}
          action={title}
          onConfirm={() => {
            setAsking(false);
            run();
          }}
          onCancel={() => setAsking(false)}
        />
      )}
    </>
  );
}
