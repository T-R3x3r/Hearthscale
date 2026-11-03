import { useState } from 'react';
import {
  CodeBlock,
  DownloadGlyph,
  GoGlyph,
  Modal,
  percentWords,
  SettingsButton,
  SidebarAction,
} from '@hearthscale/ui';
import { post } from './daemon.ts';
import { host } from './host.ts';
import type { Progress, ServerUpdate } from './types.ts';

export function UpdateRow({ update, onChanged }: { update: ServerUpdate; onChanged: () => void }) {
  const [progress, setProgress] = useState<Progress | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [pulling, setPulling] = useState(false);
  const remote = host().remote;
  const available = update.available;
  if (!available) return null;
  const shown = update.installing ?? progress;
  const elsewhere = update.package === 'window' && remote !== null;
  const press = () => {
    setFailure(null);
    if (update.package === 'container') {
      setPulling(true);
      return;
    }
    const installing =
      update.package === 'window'
        ? host().installUpdate(setProgress)
        : post('/local/server-update/install').then(onChanged);
    installing.catch((error: unknown) => {
      setProgress(null);
      setFailure(error instanceof Error ? error.message : String(error));
    });
  };
  return (
    <>
      <SidebarAction
        icon={<DownloadGlyph size={18} />}
        disabled={shown !== null || elsewhere}
        onClick={press}
        {...(elsewhere && { title: `Update in the Server window on ${remote}.` })}
      >
        {shown
          ? `Downloading ${percentWords(shown.total > 0 ? shown.received / shown.total : 0)}`
          : `Update to ${available.version}`}
      </SidebarAction>
      {(failure ?? update.error) && (
        <p className="hs-settings-note hs-model-error" role="alert">
          {failure ?? update.error}
        </p>
      )}
      {pulling && (
        <Modal title={`Update to ${available.version}`} onClose={() => setPulling(false)}>
          <p className="hs-settings-note">Pull the newer image and start the container again.</p>
          <CodeBlock code={'docker compose pull\ndocker compose up -d'} language="sh" />
          <div className="hs-model-settings-footer">
            <SettingsButton
              label="Open the guide"
              trailingIcon={<GoGlyph size={13} />}
              onClick={() =>
                void host()
                  .openExternal('https://hearthscale.com/docs/cli/start/docker#update')
                  .catch((error: unknown) =>
                    setFailure(error instanceof Error ? error.message : String(error)),
                  )
              }
            />
            <SettingsButton onClick={() => setPulling(false)}>Close</SettingsButton>
          </div>
        </Modal>
      )}
    </>
  );
}
