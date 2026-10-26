/**
 * The computers on the account a state names. The account service refuses
 * the directory of a link that ended, and the platform forgets the link
 * before it answers, so that refusal reads the state again: a computer
 * whose link ended reads as not linked at once.
 */
import { ClientError } from '@hearthscale/client';
import type { AccountDirectory, AccountState } from '@hearthscale/contract';
import { client } from '../../platform.ts';

export interface AccountReading {
  state: AccountState;
  /** Null while this computer is not linked. */
  directory: AccountDirectory | 'unavailable' | null;
}

export async function withDirectory(state: AccountState): Promise<AccountReading> {
  if (!state.linked) return { state, directory: null };
  try {
    return { state, directory: await client.account.directory() };
  } catch (e) {
    if (!(e instanceof ClientError && e.code === 'unauthorized')) {
      return { state, directory: 'unavailable' };
    }
    const after = await client.account.state();
    return { state: after, directory: after.linked ? 'unavailable' : null };
  }
}
