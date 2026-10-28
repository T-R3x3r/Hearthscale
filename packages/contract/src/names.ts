/**
 * The names the platform and its clients agree on outside the session API,
 * generated from the `names` module of the `contract` crate by `npm run
 * contract` in `apps/platform/scripts`. Do not edit: change the Rust
 * constants and run the command again.
 */
export const PLATFORM_NAMES = {
  productFolder: 'Hearthscale',
  productFolderXdg: 'hearthscale',
  platformFolder: 'platform',
  sharedFolder: 'shared',
  dataRootVariable: 'HEARTHSCALE_DATA_ROOT',
  discoveryFile: 'hearthp.json',
  platformService: 'hearthscale-platform',
  bootstrapAccount: 'bootstrap',
  accountProviders: {
    'mail-server': 'Mail server',
    'calendar-server': 'Calendar server',
    icloud: 'iCloud',
    fastmail: 'Fastmail',
    yahoo: 'Yahoo',
  },
} as const;
