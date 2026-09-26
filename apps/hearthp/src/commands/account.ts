/**
 * `hearthscale account [link|unlink|cancel]`: the link state and the
 * account's computers; `link` opens the approval in the browser and
 * waits for it; `cancel` stops a link in flight; `unlink` revokes this
 * computer's row.
 */
import { withDaemon } from './daemon.ts';

export async function account(dataRoot: string, verb: string | undefined): Promise<void> {
  await withDaemon(dataRoot, async ({ client }) => {
    if (verb === undefined) {
      const state = await client.account.state();
      console.log(
        `${state.origin}: ${state.linked ? 'linked' : state.linking ? `approval pending at ${state.linking}` : 'not linked'}`,
      );
      if (!state.linked) return;
      const directory = await client.account.directory();
      console.log(`account ${directory.account.name}`);
      for (const device of directory.devices) {
        console.log(`  ${device.name}: ${device.kind}, endpoint ${device.endpointId}`);
      }
      return;
    }
    if (verb === 'link') {
      const { linking } = await client.account.link();
      console.log(`approve this computer at ${linking}`);
      console.log('waiting for the approval; press Ctrl-C to keep waiting in the background');
      for (;;) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        const state = await client.account.state();
        if (state.linked) {
          console.log('linked');
          return;
        }
        if (!state.linking) {
          console.log('the link ended before it was approved');
          process.exitCode = 1;
          return;
        }
      }
    }
    if (verb === 'cancel') {
      await client.account.cancelLink();
      console.log('the link was cancelled');
      return;
    }
    if (verb === 'unlink') {
      await client.account.unlink();
      console.log('unlinked');
      return;
    }
    throw new Error('usage: hearthscale account [link | unlink | cancel]');
  });
}
