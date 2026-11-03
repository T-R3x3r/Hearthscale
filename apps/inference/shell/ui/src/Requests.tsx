import { useState } from 'react';
import {
  ListRow,
  Modal,
  Mono,
  SettingsButton,
  SettingsCard,
  SettingsNote,
  SettingsSection,
  shortKey,
  useFloatingTips,
} from '@hearthscale/ui';
import { post } from './daemon.ts';
import type { Knock } from './types.ts';

function useAnswer(onChanged: () => void) {
  const [pending, setPending] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const answer = async (knock: Knock, approve: boolean) => {
    setPending(knock.endpointId);
    setFailure(null);
    try {
      await post(`/local/knocks/${knock.endpointId}`, { approve, manage: false });
      onChanged();
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error));
    } finally {
      setPending(null);
    }
  };
  return { pending, failure, answer };
}

function RequestRow({
  knock,
  tip,
  pending,
  answer,
}: {
  knock: Knock;
  tip?: string;
  pending: string | null;
  answer: (knock: Knock, approve: boolean) => Promise<void>;
}) {
  const { hover, tip: floating } = useFloatingTips()(knock.endpointId, tip);
  return (
    <ListRow
      title={
        <span {...hover}>
          {knock.name && `${knock.name} `}
          <Mono>{shortKey(knock.endpointId)}</Mono>
          {floating}
        </span>
      }
      actions={
        <>
          {knock.approved === undefined && (
            <SettingsButton disabled={pending !== null} onClick={() => void answer(knock, false)}>
              Deny
            </SettingsButton>
          )}
          <SettingsButton
            strong
            disabled={pending !== null}
            onClick={() => void answer(knock, true)}
          >
            Allow
          </SettingsButton>
        </>
      }
    />
  );
}

export function RequestCards({
  knocks,
  linked,
  onClose,
  onChanged,
}: {
  knocks: Knock[];
  linked: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { pending, failure, answer } = useAnswer(onChanged);
  const waiting = knocks.filter((knock) => knock.approved === undefined);
  if (waiting.length === 0) return null;
  return (
    <Modal
      title={
        linked
          ? "A computer that is not on your account asks to use this Server's models"
          : "A computer asks to use this Server's models"
      }
      onClose={onClose}
    >
      {waiting.map((knock) => (
        <RequestRow key={knock.endpointId} knock={knock} pending={pending} answer={answer} />
      ))}
      {failure && <SettingsNote tone="bad">{failure}</SettingsNote>}
    </Modal>
  );
}

export function RequestList({
  knocks,
  linked,
  onChanged,
}: {
  knocks: Knock[];
  linked: boolean;
  onChanged: () => void;
}) {
  const { pending, failure, answer } = useAnswer(onChanged);
  const waiting = knocks.filter((knock) => knock.approved === undefined);
  const refused = knocks.filter((knock) => knock.approved === false);
  return (
    <>
      {waiting.length > 0 && (
        <>
          <SettingsSection>Waiting requests</SettingsSection>
          <SettingsCard>
            {waiting.map((knock) => (
              <RequestRow
                key={knock.endpointId}
                knock={knock}
                {...(linked && { tip: 'This computer is not on your account.' })}
                pending={pending}
                answer={answer}
              />
            ))}
          </SettingsCard>
        </>
      )}
      {refused.length > 0 && (
        <>
          <SettingsSection>Refused requests</SettingsSection>
          <SettingsCard>
            {refused.map((knock) => (
              <RequestRow key={knock.endpointId} knock={knock} pending={pending} answer={answer} />
            ))}
          </SettingsCard>
        </>
      )}
      {failure && <SettingsNote tone="bad">{failure}</SettingsNote>}
    </>
  );
}
