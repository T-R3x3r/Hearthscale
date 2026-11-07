import { useState } from 'react';
import type { InstallPlan } from '@hearthscale/contract';
import {
  ListRow,
  ModelAvatar,
  SettingsButton,
  SettingsCard,
  SettingsSection,
  sizeWords,
} from '@hearthscale/ui';
import { post } from './daemon.ts';
import { buildLabel, roleLabel } from './types.ts';

/** Who a plan is for, in words: the requesting computer and, for an app's
 *  slot, the app and the slot. */
function ownerWords(plan: InstallPlan): string {
  const from = `from ${plan.requester.slice(0, 8)}`;
  if (plan.owner.kind === 'app') {
    const vouched = plan.owner.artifact ? '' : ' (not from the Marketplace)';
    return `App "${plan.owner.app}"${vouched}, slot "${plan.owner.slot}", ${from}`;
  }
  return `Model library ${from}`;
}

/** The plans other computers submitted for this Server's decision. Each
 *  shows what it installs and costs; Approve starts it here, Deny ends it. */
export function PlanInbox({ plans, onChanged }: { plans: InstallPlan[]; onChanged: () => void }) {
  const [pending, setPending] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const waiting = plans.filter((plan) => plan.state === 'awaiting_approval');
  if (waiting.length === 0) return null;
  const decide = async (digest: string, verb: 'approve' | 'deny') => {
    setPending(digest);
    setFailure(null);
    try {
      await post(`/local/plans/${digest}/${verb}`);
      onChanged();
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error));
    } finally {
      setPending(null);
    }
  };
  return (
    <>
      <SettingsSection first>Requests from other computers</SettingsSection>
      <SettingsCard>
        {waiting.map((plan) => (
          <ListRow
            key={plan.digest}
            {...(plan.identity && { mark: <ModelAvatar identity={plan.identity} size={24} /> })}
            title={`${plan.label} ${plan.model.quantization}`.trim()}
            sub={[
              ownerWords(plan),
              `${roleLabel(plan.model.role)} on ${buildLabel(plan.runtime)}${
                plan.install ? ', which is installed with it' : ''
              }${plan.select ? `, which becomes the active ${plan.runtime.engine} build` : ''}`,
              `${plan.cost.fetchBytes === 0 ? 'Nothing to download' : `${sizeWords(plan.cost.fetchBytes)} to download`}, ${sizeWords(plan.cost.storeBytes)} on disk, ${sizeWords(plan.cost.freeBytes)} free`,
            ].join('. ')}
            actions={
              <span className="hs-model-browser-line">
                <SettingsButton
                  disabled={pending !== null}
                  onClick={() => void decide(plan.digest, 'deny')}
                >
                  Deny
                </SettingsButton>
                <SettingsButton
                  disabled={pending !== null}
                  onClick={() => void decide(plan.digest, 'approve')}
                >
                  {pending === plan.digest ? 'Starting…' : 'Approve'}
                </SettingsButton>
              </span>
            }
          />
        ))}
        {failure && (
          <p className="hs-model-error" role="alert">
            {failure}
          </p>
        )}
      </SettingsCard>
    </>
  );
}
