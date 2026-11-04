import { Menu, app, type MenuItemConstructorOptions, type Session } from 'electron';

/** Has a session's spell checker read every language the system lists. A
 *  system offers no list of languages where it checks spelling itself, on
 *  macOS. */
function checkSystemLanguages(session: Session): void {
  const offered = session.availableSpellCheckerLanguages;
  const languages = app.getPreferredSystemLanguages().flatMap((tag) => {
    const language = tag.split('-')[0];
    return (
      offered.find((one) => one === tag) ??
      offered.find((one) => one === language) ??
      offered.find((one) => one.startsWith(`${language}-`)) ??
      []
    );
  });
  if (languages.length) session.setSpellCheckerLanguages([...new Set(languages)]);
}

/**
 * Gives the text fields and the selected text of every window, view and web
 * page the system's right-click menu, with the spell checker's corrections on
 * top. A page that handles the right click itself never raises this event.
 * Each item acts on the contents that raised it: a menu role acts on the
 * focused contents, which can be a hidden web page. Each session that shows a
 * page checks the system's languages.
 */
export function registerEditMenu(): void {
  const checking = new WeakSet<Session>();
  app.on('web-contents-created', (_event, contents) => {
    if (!checking.has(contents.session)) {
      checking.add(contents.session);
      checkSystemLanguages(contents.session);
    }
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
