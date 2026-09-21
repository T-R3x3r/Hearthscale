import { useState } from 'react';
import { InfoRow, Modal, ModelFit, SettingsButton, SettingsCard } from '@hearthscale/ui';
import { post } from './daemon.ts';
import type { InstallPlan } from '@hearthscale/contract';
import { buildLabel, gb, hostLabel, roleLabel, type Host } from './types.ts';

const fileName = (path: string) => path.split('/').at(-1) ?? path;

/** The origin a runtime's archives are fetched from, as its first
 *  asset's address names it. */
function origin(plan: InstallPlan): string {
  const url = plan.runtime.assets[0]?.url;
  if (!url) return plan.runtime.name;
  const { host, pathname } = new URL(url);
  return `${host}${pathname.split('/').slice(0, 3).join('/')}`;
}

/** The review of a plan that installs a runtime as well as a model:
 *  what runs the model, what is fetched and kept, and whether the runtime
 *  is known to run here. Approve starts the whole of it. */
export function InstallReview({
  plan,
  host,
  onClose,
  onApproved,
}: {
  plan: InstallPlan;
  host: Host;
  onClose: () => void;
  onApproved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const approve = async () => {
    setBusy(true);
    setFailure(null);
    try {
      await post(`/local/plans/${plan.digest}/approve`);
      onApproved();
      onClose();
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };
  const modelBytes = plan.model.files.reduce((sum, file) => sum + file.sizeBytes, 0);
  return (
    <Modal
      title="Install runtime and download model"
      width={600}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div className="hs-scroll hs-model-settings-body">
        <p className="hs-model-settings-note">
          This model needs a runtime this computer does not have. Server installs the runtime below,
          then downloads the model. Nothing is written until you approve.
        </p>
        <SettingsCard>
          <InfoRow
            title="Runtime"
            sub={`${buildLabel(plan.runtime)} · published by Hearthscale from ${origin(plan)}`}
            value={
              <span className="hs-model-download-facts">
                {gb(plan.cost.storeBytes - modelBytes)}
              </span>
            }
          />
          <InfoRow
            title="Model"
            sub={[
              plan.model.name,
              roleLabel(plan.model.role),
              plan.model.quantization,
              plan.model.files.map((file) => fileName(file.path)).join(', '),
            ]
              .filter(Boolean)
              .join(' · ')}
            value={<span className="hs-model-download-facts">{gb(modelBytes)}</span>}
          />
          <InfoRow
            title="Download"
            sub={
              plan.cost.reusedBytes > 0
                ? `${gb(plan.cost.reusedBytes)} already on this computer is kept.`
                : `${gb(plan.cost.storeBytes)} kept on disk once installed.`
            }
            value={
              <span className="hs-model-download-facts">
                {gb(plan.cost.fetchBytes)} of {gb(plan.cost.freeBytes)} free
              </span>
            }
          />
          <InfoRow
            title="Compatibility"
            sub={
              plan.compatibility.verified
                ? 'The installed runtime passed its hardware survey.'
                : `Published for ${hostLabel(plan.runtime)}; checked on this computer after install.`
            }
            value={
              <ModelFit
                bytes={modelBytes}
                memoryMib={host.memoryMib}
                devices={host.devices}
                acceleratorRequired={plan.runtime.engine === 'diffusers'}
              />
            }
          />
        </SettingsCard>
        {failure && (
          <p className="hs-settings-note hs-model-error" role="alert">
            {failure}
          </p>
        )}
      </div>
      <div className="hs-model-settings-footer" data-single="true">
        <SettingsButton disabled={busy} onClick={onClose}>
          Cancel
        </SettingsButton>
        <SettingsButton disabled={busy} onClick={() => void approve()}>
          {busy ? 'Starting…' : 'Install and download'}
        </SettingsButton>
      </div>
    </Modal>
  );
}
