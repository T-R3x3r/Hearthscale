/** An account device needs no grant. External runtimes belong to the client's Providers page. */
import { Fragment, useState } from 'react';
import {
  InfoRow,
  Modal,
  Mono,
  SettingsButton,
  SettingsCard,
  SettingsSection,
  shortKey,
  ToggleRow,
  useFloatingTips,
} from '@hearthscale/ui';
import { post, put } from '../daemon.ts';
import { host as windowHost } from '../host.ts';
import { RequestList } from '../Requests.tsx';
import type { Host, Knock, SurfaceRow } from '../types.ts';

const MANAGES =
  'Lets that computer open the Server window in Hearthscale to download models, choose runtimes and change settings. With this off, it can still use the models.';

const LOCKED = {
  off: "Only the Server's own computer can switch this on.",
  account: 'Hearthscale on your account always manages a Server that has a setup page.',
  only: 'A Server that has a setup page always keeps one computer that can manage it.',
};

export function SurfacesPage({
  first,
  host,
  surfaces,
  knocks,
  linked,
  onChanged,
}: {
  first: boolean;
  host: Host;
  surfaces: SurfaceRow[];
  knocks: Knock[];
  linked: boolean;
  onChanged: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [help, setHelp] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const tips = useFloatingTips();

  const since = (s: SurfaceRow) =>
    s.since ? ` since ${new Date(s.since * 1000).toLocaleTimeString()}` : '';
  const holding = (s: SurfaceRow) =>
    s.models.length > 0 ? `holding ${s.models.join(', ')}` : 'holding nothing right now';
  const manageRow = (s: SurfaceRow) => {
    if (!s.switch) return null;
    const locked =
      s.switch === 'account' || s.switch === 'only'
        ? LOCKED[s.switch]
        : s.switch === 'off' && !s.manages
          ? LOCKED.off
          : null;
    return (
      <ToggleRow
        title="Can manage"
        help={locked ? `${MANAGES} ${locked}` : MANAGES}
        on={s.manages}
        {...(!locked && {
          onFlip: () =>
            void put(`/local/grants/${s.id}/manage`, { manage: !s.manages })
              .then(onChanged)
              .catch((error: Error) => setFailure(error.message)),
        })}
      />
    );
  };

  return (
    <>
      <SettingsSection first={first}>Connected surfaces</SettingsSection>
      <SettingsCard>
        {surfaces.length === 0 && (
          <InfoRow
            title="Nothing uses this engine yet."
            sub="A computer on your account or one you allow appears here."
            value={null}
          />
        )}
        {surfaces.map((s) => {
          if (s.kind === 'account') {
            const { hover, tip } = tips(
              s.id,
              s.connected ? `Connected${since(s)}, ${holding(s)}` : 'Not connected',
            );
            return (
              <Fragment key={s.id}>
                <InfoRow
                  id={s.id}
                  title={
                    <span {...hover}>
                      {s.name && `${s.name} `}
                      <Mono>{shortKey(s.id)}</Mono>
                      {tip}
                    </span>
                  }
                  value="On your account"
                />
                {manageRow(s)}
              </Fragment>
            );
          }
          return (
            <Fragment key={s.id}>
              <InfoRow
                id={s.id}
                title={
                  s.kind === 'platform' ? (
                    `The Hearthscale app on ${windowHost().remote ?? 'this computer'}`
                  ) : (
                    <Mono>{shortKey(s.id)}</Mono>
                  )
                }
                sub={`${s.connected ? 'Connected' : 'Granted but not connected'}${since(s)}, ${holding(s)}`}
                value={
                  s.kind === 'peer' ? (
                    <SettingsButton
                      label="Revoke"
                      danger
                      disabled={s.switch === 'only'}
                      {...(s.switch === 'only' && { tip: LOCKED.only })}
                      onClick={() =>
                        void post('/local/revoke', { id: s.id })
                          .then(onChanged)
                          .catch((error: Error) => setFailure(error.message))
                      }
                    />
                  ) : null
                }
              />
              {manageRow(s)}
            </Fragment>
          );
        })}
        {failure && (
          <p className="hs-settings-note hs-model-error" role="alert">
            {failure}
          </p>
        )}
      </SettingsCard>
      <RequestList knocks={knocks} linked={linked} onChanged={onChanged} />
      <SettingsSection>This device</SettingsSection>
      <SettingsCard>
        <InfoRow
          id="endpoint-id"
          title="Endpoint id"
          help="This device's address and key in one. Open it for what a device can do with it."
          helpOpen={() => setHelp(true)}
          sub={host.endpointId}
          value={
            <SettingsButton
              label={copied ? 'Copied' : 'Copy'}
              onClick={() => {
                void navigator.clipboard.writeText(host.endpointId);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            />
          }
        />
      </SettingsCard>
      {help && (
        <Modal title="What this device serves" onClose={() => setHelp(false)} width={500}>
          <div className="hs-server-help">
            <p>
              Your models run on this computer and serve other apps. Prompts and answers never leave
              your devices.
            </p>
            <p>
              The endpoint id is this device's address and key in one. Enter it in a Hearthscale app
              on another device to use these models over an encrypted connection. A new device is
              approved here, on this computer, and revoked here too.
            </p>
            <p>
              Every device on your Hearthscale account uses these models with no approval. An
              endpoint id works with no account at all.
            </p>
          </div>
        </Modal>
      )}
    </>
  );
}
