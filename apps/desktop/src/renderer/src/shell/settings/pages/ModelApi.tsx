/**
 * The Model API page: the switch that opens the model API to the programs
 * the person starts on this device, its address and token, the models it
 * serves on each device, and a card for each coding tool, which starts
 * the tool on a model in a folder the person picks, in the default
 * terminal app.
 */
import { Fragment, useCallback, useContext, useEffect, useState } from 'react';
import type { CodingTool, ModelApiModel, ModelApiState } from '@hearthscale/contract';
import {
  BrandMark,
  Button,
  CopyButton,
  InfoRow,
  ListRow,
  SettingControls,
  SettingsActions,
  SettingsButton,
  SettingsCard,
  SettingsCards,
  SettingsDocs,
  SettingsNote,
  SettingsSection,
  SettingsSelect,
  ToggleRow,
  spaces,
} from '@hearthscale/ui';
import type { TerminalRefusal } from '../../../../../main/platform/platform.ts';
import { client } from '../../../platform.ts';
import { usePlatformEvent } from '../../../events.ts';
import { settingChanged } from '../../telemetry.ts';
import { problemWords } from '../../words.ts';

/** Each coding tool's name and mark. */
const TOOLS: Record<CodingTool, { name: string; brand: 'claude' | 'codex' }> = {
  claude: { name: 'Claude Code', brand: 'claude' },
  codex: { name: 'Codex', brand: 'codex' },
};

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
  /** Where the page's rows lead in the documentation. */
  const docs = useContext(SettingsDocs);
  const [state, setState] = useState<ModelApiState | null>(null);
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState<CodingTool | null>(null);
  /** The model the person picked for each tool. */
  const [picked, setPicked] = useState<Partial<Record<CodingTool, string>>>({});
  /** A change the person asked for that failed, in words, beside what
   *  asked for it. */
  const [notice, setNotice] = useState<{ at: 'api' | CodingTool; words: string } | null>(null);
  /** Why no terminal app opened for a tool, with the command line that
   *  starts it by hand. */
  const [refused, setRefused] = useState<Partial<Record<CodingTool, TerminalRefusal>>>({});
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
        setNotice({ at: 'api', words: problemWords(e) });
        refresh();
      })
      .finally(() => setBusy(false));
  };

  const open = async (tool: CodingTool, model: string) => {
    const folder = await window.hearthscale.pickFolder();
    if (folder === null) return;
    setOpening(tool);
    setNotice(null);
    try {
      const launch = await client.modelApi.launch(tool, model);
      const refusal = await window.hearthscale.openTerminal(folder, launch.program, launch.args);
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

  const noticeAt = (at: 'api' | CodingTool) =>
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
  const modelOf = (tool: CodingTool) => state.models.find((m) => m.id === picked[tool])?.id ?? null;

  return (
    <>
      <SettingsSection first>Model API</SettingsSection>
      <SettingsCard>
        <ToggleRow
          id="settings"
          title="Let programs on this device use your models"
          help="Programs you start on this device, such as Claude Code and Codex, use the chat models of your devices at a local address. Each request carries the token."
          on={state.on}
          {...(!busy && { onFlip: flip })}
        />
        {state.on && (
          <InfoRow
            id="api"
            title="Address"
            help="The OpenAI routes answer under /v1, and the Anthropic Messages route at /v1/messages."
            value={
              <SettingControls>
                <span className="hs-mono">{state.address}</span>
                <CopyButton text={state.address} label="Copy the address" />
              </SettingControls>
            }
          />
        )}
        {state.on && state.token && (
          <InfoRow
            title="Token"
            help="Every request carries it, as a bearer token or in the x-api-key header. A new token stops the old one from working."
            value={
              <SettingControls>
                <span className="hs-mono">{hidden(state.token)}</span>
                <CopyButton text={state.token} label="Copy the token" />
                <Button disabled={busy} onClick={() => change(() => client.modelApi.newToken())}>
                  New token
                </Button>
              </SettingControls>
            }
          />
        )}
      </SettingsCard>
      {state.problem && <SettingsNote tone="bad">{state.problem}</SettingsNote>}
      {noticeAt('api')}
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
                  value={
                    <SettingControls>
                      <span className="hs-mono">{model.id}</span>
                      <CopyButton text={model.id} label={`Copy the id of ${model.name}`} />
                    </SettingControls>
                  }
                />
              ))}
            </SettingsCard>
          </Fragment>
        ))
      )}

      <SettingsSection>Coding tools</SettingsSection>
      <SettingsCards>
        {state.tools.map(({ tool, installed }) => {
          const { name, brand } = TOOLS[tool];
          const model = modelOf(tool);
          return (
            <Fragment key={tool}>
              <SettingsCard>
                <ListRow
                  id={`model-api-${tool}`}
                  mark={<BrandMark brand={brand} size={16} />}
                  title={name}
                  actions={
                    installed ? (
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
                        minWidth={spaces(45)}
                      />
                    ) : (
                      <Button onClick={docs('install')}>How to install</Button>
                    )
                  }
                />
                {installed ? (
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
                ) : (
                  <SettingsNote>{name} is not installed on this device.</SettingsNote>
                )}
                {refused[tool] && (
                  <>
                    <SettingsNote>{`${refused[tool].reason} Run this command in a terminal app.`}</SettingsNote>
                    <InfoRow
                      title="Command"
                      value={
                        <SettingControls>
                          <span className="hs-mono">{refused[tool].command}</span>
                          <CopyButton text={refused[tool].command} label="Copy the command" />
                        </SettingControls>
                      }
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
