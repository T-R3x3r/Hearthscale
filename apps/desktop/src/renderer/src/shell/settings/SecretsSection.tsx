/**
 * The secrets an MCP server names in its `env`, of a connector or of an
 * app's bundled servers: one field per name, whose value goes to this
 * computer's keychain and never comes back. A name the keychain holds
 * shows as kept, and a value typed over it replaces it.
 */
import { useCallback, useEffect, useState } from 'react';
import type { SecretSlot } from '@hearthscale/contract';
import {
  Button,
  InfoRow,
  Mono,
  SettingsActions,
  SettingsCard,
  SettingsSection,
  TextInput,
} from '@hearthscale/ui';
import { client } from '../../platform.ts';

export function SecretsSection({
  of,
  id,
  busy,
  act,
}: {
  of: 'connectors' | 'apps';
  id: string;
  busy: boolean;
  act: (work: () => Promise<unknown>) => Promise<void>;
}) {
  const [slots, setSlots] = useState<SecretSlot[]>([]);
  const [values, setValues] = useState<Record<string, string>>({});
  const read = useCallback(() => {
    void client[of]
      .secrets(id)
      .then(setSlots)
      .catch(() => {});
  }, [of, id]);
  useEffect(read, [read]);

  if (slots.length === 0) return null;
  const typed = Object.fromEntries(Object.entries(values).filter(([, value]) => value !== ''));
  return (
    <>
      <SettingsSection>Secrets</SettingsSection>
      <SettingsCard>
        {slots.map((slot) => (
          <InfoRow
            key={slot.name}
            title={<Mono>{slot.name}</Mono>}
            help="Kept in this computer's keychain, never in a file."
            value={
              <TextInput
                variant="password"
                aria-label={slot.name}
                placeholder={slot.set ? 'Kept' : 'Not set'}
                value={values[slot.name] ?? ''}
                onChange={(e) => setValues({ ...values, [slot.name]: e.target.value })}
              />
            }
          />
        ))}
        <SettingsActions>
          <Button
            variant="primary"
            disabled={busy || Object.keys(typed).length === 0}
            onClick={() =>
              void act(async () => {
                setSlots(await client[of].setSecrets(id, typed));
                setValues({});
              })
            }
          >
            Save secrets
          </Button>
        </SettingsActions>
      </SettingsCard>
    </>
  );
}
