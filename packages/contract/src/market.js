/**
 * The marketplace (`docs/launch/13-marketplace.md`): one catalogue of four
 * kinds — an app, a plugin, a connector and a theme — the categories a
 * listing may name, the payment kinds it discloses, and the theme
 * manifest with the lint every theme sheet must pass. The api writes the
 * catalogue, the daemon and the client read it, and the packer, the
 * scanner and the client all validate a theme through the one parser and
 * the one lint here.
 */
import { APP_ID_PATTERN } from './app.ts';
/** What an app or a plugin is for: one to three per listing, from this
 *  list and no other. */
export const CATEGORIES = {
    chat: 'Chat and assistants',
    writing: 'Writing',
    coding: 'Coding and developer tools',
    research: 'Research and knowledge',
    notes: 'Notes and documents',
    productivity: 'Productivity and tasks',
    communication: 'Communication',
    data: 'Data and spreadsheets',
    finance: 'Finance',
    design: 'Design and images',
    audio: 'Audio and music',
    video: 'Video',
    games: 'Games',
    education: 'Education',
    health: 'Health',
    lifestyle: 'Lifestyle',
    automation: 'Automation',
    utilities: 'Utilities',
};
export const CATEGORY_NAMES = Object.keys(CATEGORIES);
/** How many categories one listing may name. */
export const MAX_CATEGORIES = 3;
/** What a listing discloses about money, never a price: nothing is paid,
 *  something behind it is, or the whole of it is. */
export const PAYMENT_KINDS = ['free', 'optional', 'paid'];
export const PAYMENT_LABELS = {
    free: 'Free',
    optional: 'Optional payment',
    paid: 'Paid',
};
/** Checks a manifest's `categories` and `payment` fields in place; throws
 *  with the reason on the first violation. Both are optional on a
 *  manifest, and a listing requires both. */
export function checkListingFields(m) {
    if (m.categories !== undefined) {
        const list = m.categories;
        if (!Array.isArray(list) || list.length === 0 || list.length > MAX_CATEGORIES) {
            throw new Error(`"categories" must name one to ${MAX_CATEGORIES} categories`);
        }
        for (const c of list) {
            if (typeof c !== 'string' || !(c in CATEGORIES)) {
                throw new Error(`"categories" names "${String(c)}", which is not one of ${CATEGORY_NAMES.join(', ')}`);
            }
        }
        if (new Set(list).size !== list.length)
            throw new Error('"categories" names one twice');
    }
    if (m.payment !== undefined && !PAYMENT_KINDS.includes(m.payment)) {
        throw new Error(`"payment" must be one of ${PAYMENT_KINDS.join(', ')}`);
    }
}
// ---------- The archive ----------
/** What one artifact may unpack to and how many entries it may hold. The
 *  installer and the scanner both read these from inside the unzip filter,
 *  because a matching hash says nothing about what the bytes expand to. */
export const ARCHIVE_LIMITS = { bytes: 64 * 1024 * 1024, entries: 2000 };
/** Whether an archive entry's name reaches outside the folder it is
 *  unpacked into: a parent step, an absolute path, or a drive. */
export function escapingPath(name) {
    return (name.split(/[\\/]/).includes('..') ||
        name.startsWith('/') ||
        name.startsWith('\\') ||
        /^[a-zA-Z]:/.test(name));
}
// ---------- Themes ----------
/** The sheets a theme folder may hold, each worn on its own axis. */
export const THEME_SHEETS = ['theme.css', 'light.css', 'dark.css'];
/** The folders a theme may hold beside its sheets. */
export const THEME_FOLDERS = ['icons', 'fonts'];
/** Parses and validates a theme's `manifest.json`; throws with the
 *  reason on the first violation. */
export function parseThemeManifest(value) {
    const m = value;
    if (typeof m !== 'object' || m === null)
        throw new Error('manifest.json is not an object');
    for (const field of ['id', 'name', 'version', 'description']) {
        if (typeof m[field] !== 'string' || !m[field])
            throw new Error(`"${field}" must be a string`);
    }
    if (!APP_ID_PATTERN.test(m.id))
        throw new Error('"id" must be lowercase kebab-case');
    if (m.author !== undefined && typeof m.author !== 'string') {
        throw new Error('"author" must be a string');
    }
    checkListingFields({ payment: m.payment });
    return m;
}
/** What a sheet may never contain: a reach off the machine, a declaration
 *  that outranks the layer above it. */
const BANNED = [
    { find: /@import/g, why: '@import — a theme reads nothing off the network' },
    {
        find: /url\(\s*['"]?(?:https?:)?\/\//g,
        why: 'a remote url() — a theme reads nothing off the network',
    },
    { find: /!important/g, why: '!important — it would outrank the colourway above it' },
];
/** The 1-based line a character index falls on. */
function lineAt(css, index) {
    return css.slice(0, index).split('\n').length;
}
/**
 * The line of the brace that does not balance, with what is wrong with it,
 * or null when the sheet returns to depth zero exactly at its end. Braces
 * inside a string or a comment are text, not structure. A sheet is applied
 * by wrapping it in `@layer hs.theme { … }`, so one stray brace would close
 * that wrapper and leave the rest of the sheet unlayered, above everything.
 */
function braceProblem(css) {
    let depth = 0;
    let line = 1;
    let quote = null;
    for (let i = 0; i < css.length; i++) {
        const c = css[i];
        if (c === '\n')
            line++;
        if (quote) {
            if (c === '\\')
                i++;
            else if (c === quote)
                quote = null;
        }
        else if (c === '"' || c === "'") {
            quote = c;
        }
        else if (c === '/' && css[i + 1] === '*') {
            i += 2;
            while (i < css.length && !(css[i] === '*' && css[i + 1] === '/')) {
                if (css[i] === '\n')
                    line++;
                i++;
            }
            i++;
        }
        else if (c === '{') {
            depth++;
        }
        else if (c === '}') {
            depth--;
            if (depth < 0)
                return `${line}: a closing brace with no rule to close`;
        }
    }
    return depth > 0 ? `${line}: ${depth} rule${depth === 1 ? '' : 's'} left open` : null;
}
/** Every problem in one sheet, each naming the file and the line. */
export function lintThemeSheet(file, css) {
    const problems = [];
    for (const { find, why } of BANNED) {
        for (const match of css.matchAll(find)) {
            problems.push(`${file}:${lineAt(css, match.index)}: ${why}`);
        }
    }
    const brace = braceProblem(css);
    if (brace)
        problems.push(`${file}:${brace}`);
    return problems;
}
//# sourceMappingURL=market.js.map