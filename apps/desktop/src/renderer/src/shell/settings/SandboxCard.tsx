/**
 * What the machine holds a shell command to, and the elevated step that
 * provisions it: the one card, on the Permissions page and in the
 * first-run flow.
 */
import { useState } from 'react';
import type { SandboxCapabilities } from '@hearthscale/contract';
import { HelpTip, SettingsButton } from '@hearthscale/ui';
import { sandboxEnforced } from '../../levels.ts';

const HELP =
  'The fence around what a shell command may write and reach. What it enforces differs by platform.';

export function SandboxCard({
  sandbox,
  onSetUp,
  helpOpen,
}: {
  sandbox: SandboxCapabilities;
  /** The status is re-read after the elevated step answers. */
  onSetUp: () => void;
  /** The documentation behind the card, on the surface that offers it. */
  helpOpen?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    const outcome = await window.hearthscale.sandboxSetup();
    setNote(outcome.status);
    setBusy(false);
    onSetUp();
  };

  return (
    <div
      className="hs-setrow"
      data-row="sandbox"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        padding: '10px 18px 14px',
      }}
    >
      <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span style={{ fontSize: 'var(--fs-row)', color: 'var(--text)' }}>{sandbox.status}</span>
        {helpOpen && <HelpTip text={HELP} onOpen={helpOpen} />}
      </span>
      {/* The elevated step provisions the Windows sandbox account and its
          network fence; no other platform has one, so elsewhere the status
          sentence — which names the missing program — is the whole row. */}
      {!sandboxEnforced(sandbox) && window.hearthscale.platform === 'win32' && (
        <SettingsButton
          strong
          label={busy ? 'Waiting for the administrator prompt…' : 'Set up (administrator)'}
          onClick={() => {
            if (!busy) void run();
          }}
        />
      )}
      {note && (
        <span style={{ fontSize: 'var(--fs-body)', color: 'var(--mut)' }}>
          {note} A restart of Hearthscale applies it.
        </span>
      )}
    </div>
  );
}
