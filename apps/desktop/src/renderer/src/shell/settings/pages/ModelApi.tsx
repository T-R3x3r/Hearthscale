/**
 * The Model API page: the switch that opens the model API to the programs
 * the person starts on this device, its address and token, the models it
 * serves on each device, and a card for each coding tool the platform
 * names, which starts the tool on a model in a folder the person picks, in
 * the default terminal app.
 */
import { Fragment, useCallback, useEffect, useState } from 'react';
import type { ModelApiModel, ModelApiState } from '@hearthscale/contract';
import {
  BrandMark,
  Button,
  CopyValue,
  InfoRow,
  isBrand,
  ListRow,
  SettingControls,
  SettingsActions,
  SettingsButton,
  SettingsCard,
  SettingsCards,
  SettingsNote,
  SettingsSection,
  SettingsSelect,
  ToggleRow,
} from '@hearthscale/ui';
import type { TerminalRefusal } from '../../../../../main/platform/platform.ts';
import { client } from '../../../platform.ts';
import { usePlatformEvent } from '../../../events.ts';
import { settingChanged } from '../../telemetry.ts';
import { problemWords } from '../../words.ts';

/** A token as the page shows it: hidden but for its last four characters,
 *  which change with a new token. */
const hidden = (token: string) => `••••••••${token.slice(-4)}`;

/** The models in groups by the device whose Server runs them, in the
 *  order the devices first appear. */
function byDevice(models: ModelApiModel[]): [string, ModelApiModel[]][] {
  const groups = new Map<string, ModelApiModel[]>();
  for (const model of models)
    groups.set(model.device, [...(groups.get(model.device) ?? []), model]);
  return [...groups];
}

export function ModelApiPage() {
  const [state, setState] = useState<ModelApiState | null>(null);
  const [busy, setBusy] = useState(false);
  /** The tool whose terminal app is opening. */
  const [opening, setOpening] = useState<string | null>(null);
  /** The model the person picked for each tool. */
  const [picked, setPicked] = useState<Record<string, string>>({});
  /** A change the person asked for that failed, in words, beside what
   *  asked for it: the model API's card, or a tool's. */
  const [notice, setNotice] = useState<{ at: string | null; words: string } | null>(null);
  /** Why no terminal app opened for a tool, with the command line that
   *  starts it by hand. */
  const [refused, setRefused] = useState<Record<string, TerminalRefusal>>({});
  /** Why the state did not read, until a read succeeds. */
  const [unread, setUnread] = useState<string | null>(null);

  const refresh = useCallback(
    () =>
      void client.modelApi.state().then(
        (next) => {
          setState(next);
          setUnread(null);
        },
        (e: unknown) => setUnread(problemWords(e)),
      ),
    [],
  );
  useEffect(refresh, [refresh]);
  usePlatformEvent(
    ['model-api.changed', 'provider.changed', 'installs.changed', 'model.residency'],
    refresh,
  );

  const change = (run: () => Promise<ModelApiState>, after?: () => void) => {
    setBusy(true);
    setNotice(null);
    void run()
      .then((next) => {
        setState(next);
        after?.();
      })
      .catch((e: unknown) => {
        setNotice({ at: null, words: problemWords(e) });
        refresh();
      })
      .finally(() => setBusy(false));
  };

  const open = async (tool: string, model: string) => {
    const folder = await window.hearthscale.pickFolder();
    if (folder === null) return;
    setOpening(tool);
    setNotice(null);
    try {
      const refusal = await window.hearthscale.openCodingTool(tool, model, folder);
      setRefused((now) => {
        const { [tool]: _, ...others } = now;
        return refusal ? { ...others, [tool]: refusal } : others;
      });
    } catch (e) {
      setNotice({ at: tool, words: problemWords(e) });
    } finally {
      setOpening(null);
    }
  };

  const noticeAt = (at: string | null) =>
    notice?.at === at && <SettingsNote tone="bad">{notice.words}</SettingsNote>;

  const unreadNote = unread && <SettingsNote tone="bad">{unread}</SettingsNote>;
  if (!state) return unreadNote || null;

  const flip = () => {
    const on = !state.on;
    change(
      () => client.modelApi.setOn(on),
      () => settingChanged({ setting: 'model_api', value: on }),
    );
  };
  /** The model the person picked for a tool, while the model API serves
   *  it. */
  const modelOf = (tool: string) => state.models.find((m) => m.id === picked[tool])?.id ?? null;

  return (
    <>
      <SettingsSection first>Model API</SettingsSection>
      <SettingsCard>
        <ToggleRow
          id="settings"
          title="Let programs on this device use your models"
          help="Programs you start on this device use the chat models of your devices at a local address. Each request carries the token."
          on={state.on}
          {...(!busy && { onFlip: flip })}
        />
        {state.on && (
          <InfoRow
            id="api"
            title="Address"
            help="The OpenAI routes answer under /v1, and the Anthropic Messages route at /v1/messages."
            value={<CopyValue value={state.address} label="Copy the address" />}
          />
        )}
        {state.on && state.token && (
          <InfoRow
            title="Token"
            help="Every request carries it, as a bearer token or in the x-api-key header. A new token stops the old one from working."
            value={
              <SettingControls>
                <CopyValue value={state.token} shown={hidden(state.token)} label="Copy the token" />
                <Button disabled={busy} onClick={() => change(() => client.modelApi.newToken())}>
                  New token
                </Button>
              </SettingControls>
            }
          />
        )}
      </SettingsCard>
      {state.problem && <SettingsNote tone="bad">{state.problem}</SettingsNote>}
      {noticeAt(null)}
      {unreadNote}

      {state.models.length === 0 ? (
        <>
          <SettingsSection>Models</SettingsSection>
          <SettingsCard>
            <SettingsNote>No chat model is ready on your devices.</SettingsNote>
          </SettingsCard>
        </>
      ) : (
        byDevice(state.models).map(([device, models]) => (
          <Fragment key={device}>
            <SettingsSection>{device}</SettingsSection>
            <SettingsCard>
              {models.map((model) => (
                <InfoRow
                  key={model.id}
                  title={model.name}
                  value={<CopyValue value={model.id} label={`Copy the id of ${model.name}`} />}
                />
              ))}
            </SettingsCard>
          </Fragment>
        ))
      )}

      <SettingsSection>Coding tools</SettingsSection>
      <SettingsCards>
        {state.tools.map(({ tool, name }) => {
          const model = modelOf(tool);
          const refusal = refused[tool];
          return (
            <Fragment key={tool}>
              <SettingsCard>
                <ListRow
                  id={`model-api-${tool}`}
                  {...(isBrand(tool) && { mark: <BrandMark brand={tool} /> })}
                  title={name}
                  actions={
                    <SettingsSelect
                      label={`Model for ${name}`}
                      value={model ?? ''}
                      placeholder="Choose a model"
                      disabled={state.models.length === 0}
                      options={state.models.map((m) => ({
                        value: m.id,
                        label: m.name,
                        sub: m.device,
                      }))}
                      onPick={(id) => setPicked({ ...picked, [tool]: id })}
                    />
                  }
                />
                <SettingsActions>
                  <SettingsButton
                    label="Open in a folder…"
                    disabled={model === null || opening !== null}
                    tip={
                      state.models.length === 0
                        ? 'No chat model is ready on your devices.'
                        : model === null
                          ? 'Choose a model first.'
                          : `Choose a folder, and ${name} starts there in your terminal app.`
                    }
                    onClick={() => model && void open(tool, model)}
                  />
                </SettingsActions>
                {refusal && (
                  <>
                    <SettingsNote>{`${refusal.reason} Run this command in a terminal app.`}</SettingsNote>
                    <InfoRow
                      title="Command"
                      value={<CopyValue value={refusal.command} label="Copy the command" />}
                    />
                  </>
                )}
              </SettingsCard>
              {noticeAt(tool)}
            </Fragment>
          );
        })}
      </SettingsCards>
    </>
  );
}
