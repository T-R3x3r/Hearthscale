/**
 * Surfaces: who uses this engine. The Hearthscale app on this computer,
 * and every device that holds a standing grant — each with the models it
 * is holding right now, and the revoke that ends it. External runtimes are
 * not here: they are the client's, on its Providers page.
 */
import { useState } from 'react';
import {
  HelpTip,
  InfoRow,
  Modal,
  MonoLabel,
  SettingsButton,
  SettingsCard,
  SettingsSection,
} from '@hearthscale/ui';
import { post } from '../daemon.ts';
import { shortKey, type Host, type SurfaceRow } from '../types.ts';

export function SurfacesPage({
  host,
  surfaces,
  onChanged,
}: {
  host: Host;
  surfaces: SurfaceRow[];
  onChanged: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [help, setHelp] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const holding = (s: SurfaceRow) =>
    s.models.length > 0 ? `holding ${s.models.join(', ')}` : 'holding nothing right now';

  return (
    <>
      <SettingsSection>Connected surfaces</SettingsSection>
      <SettingsCard>
        {surfaces.length === 0 && (
          <InfoRow
            title="Nothing uses this engine yet."
            sub="A device you approve appears here while it holds a model."
            value={null}
          />
        )}
        {surfaces.map((s) => (
          <InfoRow
            key={s.id}
            id={s.id}
            title={
              s.kind === 'platform' ? (
                'The Hearthscale app on this computer'
              ) : (
                <MonoLabel size={11}>{shortKey(s.id)}</MonoLabel>
              )
            }
            sub={[
              s.connected ? 'connected' : 'granted, not connected',
              ...(s.since ? [`since ${new Date(s.since * 1000).toLocaleTimeString()}`] : []),
              holding(s),
            ].join(' · ')}
            value={
              s.kind === 'peer' ? (
                <SettingsButton
                  label="Revoke"
                  danger
                  onClick={() =>
                    void post('/local/revoke', { id: s.id })
                      .then(onChanged)
                      .catch((error: Error) => setFailure(error.message))
                  }
                />
              ) : null
            }
          />
        ))}
        {failure && (
          <p className="hs-settings-note hs-model-error" role="alert">
            {failure}
          </p>
        )}
      </SettingsCard>
      <SettingsSection>This device</SettingsSection>
      <SettingsCard>
        <InfoRow
          id="endpoint-id"
          title={
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              Endpoint id
              <span onClick={() => setHelp(true)} style={{ cursor: 'pointer' }}>
                <HelpTip text="This device's address and key in one. Open it for what a device can do with it." />
              </span>
            </span>
          }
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
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 18,
              padding: '18px 20px 22px',
              fontSize: 'var(--fs-md)',
              lineHeight: 1.65,
              color: 'var(--mut)',
            }}
          >
            <p style={{ margin: 0 }}>
              Your models run on this computer and serve other apps. Nothing leaves your devices.
            </p>
            <p style={{ margin: 0 }}>
              The endpoint id is this device's address and key in one. Enter it in a Hearthscale app
              on another device to use these models over an encrypted connection. A new device is
              approved here, on this computer, and revoked here too.
            </p>
            <p style={{ margin: 0 }}>
              A Hearthscale account lists your devices so they can find each other. Everything here
              works without one.
            </p>
          </div>
        </Modal>
      )}
    </>
  );
}
