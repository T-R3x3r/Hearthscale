import { Menu, app, type MenuItemConstructorOptions } from 'electron';

/**
 * Gives the text fields of every window, view and web page the system's
 * right-click menu, with the spell checker's corrections on top. A page that
 * handles the right click itself never raises this event. Each item acts on
 * the contents that raised it: a menu role acts on the focused contents, which
 * can be a hidden web page.
 */
export function registerEditMenu(): void {
  app.on('web-contents-created', (_event, contents) => {
    contents.on('context-menu', (_event, { isEditable, dictionarySuggestions, editFlags }) => {
      if (!isEditable) return;
      const corrections = dictionarySuggestions.map((word): MenuItemConstructorOptions => ({
        label: word,
        click: () => contents.replaceMisspelling(word),
      }));
      Menu.buildFromTemplate([
        ...corrections,
        ...(corrections.length ? [{ type: 'separator' as const }] : []),
        {
          label: 'Cut',
          accelerator: 'CommandOrControl+X',
          enabled: editFlags.canCut,
          click: () => contents.cut(),
        },
        {
          label: 'Copy',
          accelerator: 'CommandOrControl+C',
          enabled: editFlags.canCopy,
          click: () => contents.copy(),
        },
        {
          label: 'Paste',
          accelerator: 'CommandOrControl+V',
          enabled: editFlags.canPaste,
          click: () => contents.paste(),
        },
        {
          label: 'Select All',
          accelerator: 'CommandOrControl+A',
          enabled: editFlags.canSelectAll,
          click: () => contents.selectAll(),
        },
      ]).popup();
    });
  });
}
