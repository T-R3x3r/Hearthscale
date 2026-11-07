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
  accelerator:
    '^(Escape|(Left|Right)(Control|Shift|Alt|Super)(\\+(Left|Right)(Control|Shift|Alt|Super))*|CapsLock|NumLock|ScrollLock|Pause|Menu|Insert|F([1-9]|1[0-9]|2[0-4])|((Control|Alt|Shift|Super|Command)\\+)*Mouse[345]|((Command|Cmd|Control|Ctrl|CommandOrControl|CmdOrCtrl|Alt|Option|AltGr|Shift|Super|Meta)\\+)+([A-Z0-9]|F([1-9]|1[0-9]|2[0-4])|Space|Tab|Enter|Return|Up|Down|Left|Right|Home|End|PageUp|PageDown|Escape|Esc|Backspace|Delete|Insert|Plus))$',
  personKeys:
    '^((Left|Right)(Control|Shift|Alt|Super)(\\+(Left|Right)(Control|Shift|Alt|Super))*|CapsLock|NumLock|ScrollLock|Pause|Menu|Insert|F([1-9]|1[0-9]|2[0-4])|((Control|Alt|Shift|Super|Command)\\+)*Mouse[345])$',
  accountProviders: {
    'mail-server': 'Mail server',
    'calendar-server': 'Calendar server',
    icloud: 'iCloud',
    fastmail: 'Fastmail',
    yahoo: 'Yahoo',
  },
} as const;
