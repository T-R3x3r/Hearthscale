import { useState } from 'react';
import { InfoRow, Modal, ModelFit, SettingsButton, SettingsCard, sizeWords } from '@hearthscale/ui';
import { post } from './daemon.ts';
import { fitFiles, type InstallPlan } from '@hearthscale/contract';
import { buildLabel, hostLabel, roleLabel, type Host } from './types.ts';

const fileName = (path: string) => path.split('/').at(-1) ?? path;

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
          {plan.install
            ? 'This model needs a runtime build this device does not have. The build below is installed first, then the model is downloaded.'
            : 'This model needs a runtime build that is on this device but not in use.'}
          {plan.select
            ? ` The build becomes the active ${plan.runtime.engine} build, which every ${plan.runtime.engine} model then runs on.`
            : ''}{' '}
          Nothing is written until you approve.
        </p>
        <SettingsCard>
          <InfoRow
            title="Runtime"
            sub={`${buildLabel(plan.runtime)} from ${plan.runtime.repo}`}
            value={
              <span className="hs-model-download-facts">
                {sizeWords(plan.cost.storeBytes - modelBytes)}
              </span>
            }
          />
          <InfoRow
            title="Model"
            sub={`${[plan.label, roleLabel(plan.model.role), plan.model.quantization]
              .filter(Boolean)
              .join(', ')} (${plan.model.files.map((file) => fileName(file.path)).join(', ')})`}
            value={<span className="hs-model-download-facts">{sizeWords(modelBytes)}</span>}
          />
          <InfoRow
            title="Download"
            sub={
              plan.cost.reusedBytes > 0
                ? `${sizeWords(plan.cost.reusedBytes)} already on this device is kept.`
                : `${sizeWords(plan.cost.storeBytes)} kept on disk once installed.`
            }
            value={
              <span className="hs-model-download-facts">
                {sizeWords(plan.cost.fetchBytes)} of {sizeWords(plan.cost.freeBytes)} free
              </span>
            }
          />
          <InfoRow
            title="Compatibility"
            sub={
              plan.verified
                ? 'The installed runtime passed its hardware survey.'
                : `Published for ${hostLabel(plan.runtime)}, and checked on this device after install.`
            }
            value={
              <ModelFit
                {...fitFiles(plan.model.files)}
                role={plan.model.role}
                computer={host.computer}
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
