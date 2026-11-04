import { Menu, app, type MenuItemConstructorOptions } from 'electron';

/**
 * Gives the text fields and the selected text of every window, view and web
 * page the system's right-click menu, with the spell checker's corrections on
 * top. A page that handles the right click itself never raises this event.
 * Each item acts on the contents that raised it: a menu role acts on the
 * focused contents, which can be a hidden web page.
 */
export function registerEditMenu(): void {
  app.on('web-contents-created', (_event, contents) => {
    contents.on('context-menu', (_event, params) => {
      const { isEditable, selectionText, misspelledWord, dictionarySuggestions, editFlags } =
        params;
      if (!isEditable && !selectionText) return;
      const spelling: MenuItemConstructorOptions[] = misspelledWord
        ? [
            ...dictionarySuggestions.map((word) => ({
              label: word,
              click: () => contents.replaceMisspelling(word),
            })),
            {
              label: 'Add to dictionary',
              click: () => contents.session.addWordToSpellCheckerDictionary(misspelledWord),
            },
            { type: 'separator' },
          ]
        : [];
      Menu.buildFromTemplate([
        ...spelling,
        {
          label: 'Cut',
          accelerator: 'CommandOrControl+X',
          visible: isEditable,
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
          visible: isEditable,
          enabled: editFlags.canPaste,
          click: () => contents.paste(),
        },
        {
          label: 'Select All',
          accelerator: 'CommandOrControl+A',
          visible: isEditable,
          enabled: editFlags.canSelectAll,
          click: () => contents.selectAll(),
        },
      ]).popup();
    });
  });
}
