/**
 * Writes the bundled Cupertino theme's `icons/` folder: one `<role>.svg`
 * for every interface role `src/shell-icons.tsx` names and one
 * `chat/<role>.svg` for every transcript role `src/chat-icons.tsx` names,
 * each copied from the `remixicon` package (Apache-2.0) at the line variant
 * of the role's mark. The names below are the ones shown on
 * https://remixicon.com/; the roles are checked against the two source
 * files, so a role added there without a name here stops the run.
 *
 * The drop-in reader draws every file as a mask in the text colour, so the
 * copy is byte-for-byte and nothing in it is rewritten.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
// Resolved rather than joined: a hoisted install puts the package in the
// workspace root's node_modules, not this one's.
const ICONS = join(fileURLToPath(import.meta.resolve('remixicon/package.json')), '..', 'icons');
const OUT = join(ROOT, '../../apps/desktop/resources/themes/cupertino/icons');

/** Interface role → the Remix line mark the port draws it with. Four roles
 *  are drawn as rectangles by the built-in set and have no Remix mark of
 *  their own; they take the layout marks nearest what they mean. */
const INTERFACE = {
  help: 'question-line',
  person: 'user-3-line',
  gear: 'settings-line',
  dots: 'more-line',
  kebab: 'more-2-line',
  plus: 'add-line',
  pin: 'pushpin-2-line',
  pencil: 'edit-2-line',
  archive: 'archive-line',
  trash: 'delete-bin-line',
  'chevron-right': 'arrow-right-s-line',
  'chevron-down': 'arrow-down-s-line',
  laptop: 'cpu-line',
  network: 'server-line',
  cloud: 'cloud-line',
  subscription: 'account-circle-line',
  check: 'check-line',
  'side-wide': 'layout-left-line',
  'side-narrow': 'layout-left-2-line',
  'panel-open': 'layout-right-line',
  'panel-closed': 'layout-right-2-line',
  market: 'apps-line',
  folder: 'folder-line',
  doc: 'file-line',
  back: 'arrow-left-line',
  forward: 'arrow-right-line',
  reload: 'refresh-line',
  expand: 'fullscreen-line',
  search: 'search-line',
  go: 'arrow-right-up-line',
  send: 'arrow-up-line',
  retry: 'restart-line',
  edit: 'edit-line',
  'attach-plus': 'add-line',
  'lock-closed': 'lock-line',
  'lock-open': 'lock-unlock-line',
  palette: 'palette-line',
  keyboard: 'keyboard-box-line',
  package: 'box-3-line',
  plug: 'plug-line',
  clock: 'time-line',
  eye: 'eye-line',
  terminal: 'terminal-box-line',
  brain: 'brain-line',
  sun: 'sun-line',
  moon: 'moon-line',
  chat: 'chat-3-line',
  hammer: 'hammer-line',
  code: 'code-s-slash-line',
  cursor: 'cursor-line',
  scroll: 'expand-up-down-line',
  image: 'image-line',
  table: 'table-line',
  // `flow-chart` and `hand` ship in one outline variant only.
  diagram: 'flow-chart',
  chart: 'bar-chart-line',
  fork: 'git-fork-line',
  branch: 'git-branch-line',
  'tree-chevron': 'arrow-right-s-line',
  tune: 'equalizer-line',
  copy: 'file-copy-line',
  'level-manual': 'hand',
  'level-auto': 'shield-check-line',
  'level-skip': 'shield-line',
  integrations: 'puzzle-line',
  skills: 'receipt-line',
  update: 'download-2-line',
  download: 'download-line',
  'progress-1': 'progress-1-line',
  'progress-2': 'progress-2-line',
  'progress-3': 'progress-3-line',
  'progress-4': 'progress-4-line',
  'progress-5': 'progress-5-line',
  'progress-6': 'progress-6-line',
  'progress-7': 'progress-7-line',
  'progress-8': 'progress-8-line',
  restart: 'refresh-line',
  server: 'cpu-line',
  close: 'close-line',
  globe: 'global-line',
  'project-open': 'folder-open-line',
  'project-closed': 'folder-line',
  'project-open-empty': 'folder-open-line',
  'project-closed-empty': 'folder-line',
};

/** Transcript role → its Remix line mark. The built-in set already draws
 *  these in line variants, so the port carries the same names. */
const CHAT = {
  back: 'arrow-left-line',
  brain: 'brain-line',
  camera: 'camera-line',
  check: 'check-line',
  'chevron-down': 'arrow-down-s-line',
  alert: 'error-warning-line',
  clock: 'time-line',
  code: 'code-line',
  eye: 'eye-line',
  globe: 'global-line',
  hammer: 'hammer-line',
  image: 'image-line',
  keyboard: 'keyboard-line',
  click: 'cursor-line',
  scroll: 'scroll-to-bottom-line',
  search: 'search-line',
  pen: 'edit-box-line',
  terminal: 'terminal-line',
  wrench: 'tools-line',
  x: 'close-line',
};

const files = new Map();
for (const category of readdirSync(ICONS)) {
  for (const file of readdirSync(join(ICONS, category))) {
    if (file.endsWith('.svg')) files.set(file.slice(0, -4), join(ICONS, category, file));
  }
}

/** The roles one source file declares, from its `remix`/`glyph`/`mark` calls. */
function rolesIn(source, calls) {
  const text = readFileSync(join(ROOT, 'src', source), 'utf8');
  const find = new RegExp(`\\b(?:${calls.join('|')})\\(\\s*'([^']+)'`, 'g');
  return new Set([...text.matchAll(find)].map((m) => m[1]));
}

function write(dir, map, source, calls) {
  const roles = rolesIn(source, calls);
  for (const role of roles) {
    if (!map[role])
      throw new Error(`${source} names the role "${role}", which has no Remix line mark here`);
  }
  for (const role of Object.keys(map)) {
    if (!roles.has(role)) throw new Error(`no role "${role}" in ${source}`);
  }
  mkdirSync(dir, { recursive: true });
  for (const [role, name] of Object.entries(map)) {
    const file = files.get(name);
    if (!file) throw new Error(`no Remix icon named "${name}"`);
    writeFileSync(join(dir, `${role}.svg`), readFileSync(file));
  }
  return roles.size;
}

rmSync(OUT, { recursive: true, force: true });
const interfaceRoles = write(OUT, INTERFACE, 'shell-icons.tsx', ['remix', 'glyph']);
const chatRoles = write(join(OUT, 'chat'), CHAT, 'chat-icons.tsx', ['mark']);
writeFileSync(join(OUT, 'manifest.json'), '{"name":"Cupertino"}\n');
console.log(`cupertino/icons: ${interfaceRoles} interface roles, ${chatRoles} chat roles`);
