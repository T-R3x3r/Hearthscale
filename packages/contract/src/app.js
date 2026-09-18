/**
 * The app contract's shared shapes (`docs/PLATFORM.md` §7). An app is a
 * folder under `<data>/apps/<id>/` with fixed file names — `app.json`
 * (this schema), an optional CommonJS `backend.js`, an optional ES-module
 * `ui.js` with `ui.css`, `skills/`, `prompt/`, `assets/`, and the
 * `icon.svg` or `icon.png` the manifest's `icon` names.
 * The presence of a file declares the half; there are no configurable
 * entry points.
 *
 * The manifest declares every id a client must draw; code only binds an
 * implementation to a declared id. `mutating` and `outbound` on a tool are
 * consented facts: the user saw them on the enable card, they are believed
 * (rule 7), and registration cannot lower them.
 */
import { checkListingFields } from './market.ts';
/** Core tool names an app tool may never take. */
export const CORE_TOOL_NAMES = new Set(['read', 'write', 'edit', 'find', 'bash', 'create_image']);
export const APP_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
export const APP_TOOL_NAME_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;
/** The transcript's mark roles, the closed list a tool declaration names
 *  one of: the names `packages/app-sdk/app.schema.json` publishes as
 *  `chatIcon` and `packages/ui/src/chat-icons.tsx` draws. */
export const CHAT_ICON_NAMES = [
    'back',
    'brain',
    'camera',
    'check',
    'chevron-down',
    'alert',
    'clock',
    'code',
    'eye',
    'globe',
    'hammer',
    'image',
    'keyboard',
    'click',
    'scroll',
    'search',
    'pen',
    'terminal',
    'wrench',
    'x',
];
/** Whether one card can serve one agent: the kind it answers, the tool
 *  definitions it takes when the agent needs them, and a window, since a
 *  card that states none is never offered. `vision` is not a term: the
 *  core describes an image for a card that cannot read one, so the flag
 *  never costs the app a model. */
export function meetsModelRequirement(card, block) {
    return (card.kind === block.kind && (!block.tools || card.tools) && card.contextTokens !== undefined);
}
/** What the agent needs of a model, in the words a refusal and an enable
 *  card use. */
export function modelRequirementWords(block) {
    const noun = `${block.kind === 'chat' ? 'a' : 'an'} ${block.kind} model`;
    return block.tools ? `${noun} that takes tool definitions` : noun;
}
/** Whether a manifest is a plugin rather than an app: it publishes a
 *  connector for other apps to use, but has no agent and no main view, so
 *  the user never opens it directly. A plugin is absent from the sidebar
 *  and lives in its own settings section. An app that publishes a
 *  connector but is also interactive (an agent or a main view) stays an
 *  app. */
export function isPlugin(manifest) {
    return Boolean(manifest.publishes) && !manifest.agent && !manifest.contributes?.main;
}
/** Parses and validates a manifest object; throws with a human-readable
 *  reason on the first violation. */
export function parseAppManifest(value) {
    const m = value;
    if (typeof m !== 'object' || m === null)
        throw new Error('app.json is not an object');
    for (const field of ['id', 'name', 'version']) {
        if (typeof m[field] !== 'string' || !m[field])
            throw new Error(`"${field}" must be a string`);
    }
    if (!APP_ID_PATTERN.test(m.id)) {
        throw new Error('"id" must be lowercase kebab-case');
    }
    if (typeof m.api !== 'number' || !Number.isInteger(m.api)) {
        throw new Error('"api" must be an integer');
    }
    checkListingFields(m);
    for (const brought of ['models', 'providers']) {
        if (m[brought] !== undefined) {
            throw new Error(`"${brought}" is not a manifest field: an app states what it needs of a model in "agent.model" — a kind, "tools", "vision" and an optional list of models it runs well on — and never brings a model of its own`);
        }
    }
    const disclosures = m.disclosures;
    if (!disclosures ||
        !Array.isArray(disclosures.network) ||
        !Array.isArray(disclosures.pathsOutsideDataRoot)) {
        throw new Error('"disclosures" must carry "network" and "pathsOutsideDataRoot" arrays');
    }
    if (m.tools !== undefined) {
        if (!Array.isArray(m.tools))
            throw new Error('"tools" must be an array');
        const seen = new Set();
        // The core-name guard protects the app's own agent, where registered
        // tools share a namespace with the core kit. A publishing app with no
        // agent has no such namespace, and its consumers always see the
        // slot-prefixed name.
        const guardsCoreNames = m.agent !== undefined || m.publishes === undefined;
        for (const tool of m.tools) {
            if (typeof tool.name !== 'string' || !APP_TOOL_NAME_PATTERN.test(tool.name)) {
                throw new Error(`tool name "${String(tool.name)}" is invalid`);
            }
            if (guardsCoreNames && CORE_TOOL_NAMES.has(tool.name)) {
                throw new Error(`tool name "${tool.name}" is a core tool name`);
            }
            if (seen.has(tool.name))
                throw new Error(`tool name "${tool.name}" is declared twice`);
            seen.add(tool.name);
            if (typeof tool.mutating !== 'boolean' || typeof tool.outbound !== 'boolean') {
                throw new Error(`tool "${tool.name}" must declare "mutating" and "outbound"`);
            }
            if (tool.minParams !== undefined &&
                (typeof tool.minParams !== 'number' || tool.minParams <= 0)) {
                throw new Error(`tool "${tool.name}" has a "minParams" that is not a parameter count`);
            }
            // The mark is a name from a closed list, resolved against the table
            // the client ships, so an unknown one is refused here rather than
            // missing at draw time.
            if (tool.icon !== undefined && !CHAT_ICON_NAMES.includes(tool.icon)) {
                throw new Error(`tool "${tool.name}" names an unknown mark "${String(tool.icon)}"`);
            }
        }
    }
    // `here` binds the session the creating call ran in, and a manifest is
    // read at boot with no call and no session to bind.
    const contributes = m.contributes;
    for (const s of contributes?.schedules ?? []) {
        if (s.session !== undefined && s.session !== 'new' && s.session !== 'named') {
            throw new Error(`schedule "${s.id}" declares "session": "${String(s.session)}" — a declared schedule runs in a new or a named session`);
        }
    }
    for (const id of m.recommends ?? []) {
        if (typeof id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(id)) {
            throw new Error(`"recommends" holds an invalid connector id: ${String(id)}`);
        }
    }
    if (m.onboarding !== undefined) {
        const intro = m.onboarding;
        if (typeof intro.version !== 'number' || !Number.isInteger(intro.version)) {
            throw new Error('"onboarding.version" must be an integer');
        }
        if (!Array.isArray(intro.cards) || intro.cards.length === 0) {
            throw new Error('"onboarding.cards" must hold at least one card');
        }
        for (const card of intro.cards) {
            if (typeof card.title !== 'string' || !card.title) {
                throw new Error('every "onboarding" card must carry a "title"');
            }
            // The picture leaves the folder through the route that serves the
            // manifest's icon, which lets out those names and nothing else.
            if (card.image !== undefined) {
                const served = card.image === 'icon.svg' ||
                    card.image === 'icon.png' ||
                    card.image.startsWith('assets/');
                if (!served || card.image.includes('..')) {
                    throw new Error(`onboarding card "${card.title}" names an image outside the app's served files: an image is "icon.svg", "icon.png" or a path under "assets/"`);
                }
            }
            for (const row of card.rows ?? []) {
                if (!CHAT_ICON_NAMES.includes(row.icon)) {
                    throw new Error(`onboarding card "${card.title}" names an unknown mark "${String(row.icon)}"`);
                }
            }
        }
    }
    if (m.sandbox !== undefined && m.sandbox !== 'core' && m.sandbox !== 'own') {
        throw new Error(`"sandbox" must be "core" or "own"`);
    }
    if (m.sandbox === 'own' && !m.uses?.includes('exec')) {
        throw new Error(`"sandbox": "own" requires "uses" to include "exec"`);
    }
    for (const target of Object.keys(m.extends ?? {})) {
        if (!APP_ID_PATTERN.test(target)) {
            throw new Error(`"extends" names "${target}", which is not an app id`);
        }
    }
    if (m.sessions !== undefined && m.sessions !== 'many' && m.sessions !== 'one') {
        throw new Error('"sessions" must be "many" or "one"');
    }
    if (m.projects !== undefined && typeof m.projects !== 'boolean') {
        throw new Error('"projects" must be a boolean');
    }
    if (m.projects === true && m.sessions !== 'many') {
        throw new Error('"projects" requires "sessions": "many"');
    }
    if (m.agent !== undefined) {
        if (m.sessions === undefined)
            throw new Error('an "agent" requires "sessions"');
        const model = m.agent.model;
        if (typeof model !== 'object' || model === null) {
            throw new Error('an "agent" must declare "model": what it needs of a model');
        }
        if (model.kind !== 'chat' && model.kind !== 'embedding' && model.kind !== 'image') {
            throw new Error('"agent.model.kind" must be "chat", "embedding" or "image"');
        }
        if (typeof model.tools !== 'boolean' || typeof model.vision !== 'boolean') {
            throw new Error('"agent.model" must declare "tools" and "vision"');
        }
        if (model.models !== undefined) {
            if (!Array.isArray(model.models) || model.models.some((id) => typeof id !== 'string')) {
                throw new Error('"agent.model.models" must be an array of model ids');
            }
        }
        // An agent that carries tools needs a model that takes tool
        // definitions: the requirement is what the resolver matches a card
        // against, so a tool-carrying agent that asks for none would run on a
        // model that can never call one.
        const carries = Array.isArray(m.tools) && m.tools.length > 0 ? 'its own "tools"' : null;
        const uses = m.uses?.find((u) => u.startsWith('tools.'));
        const carrying = carries ?? (uses ? `"uses": "${uses}"` : null);
        if (carrying && model.tools !== true) {
            throw new Error(`an "agent" that carries ${carrying} requires "agent.model.tools": true`);
        }
    }
    if (m.publishes !== undefined) {
        const p = m.publishes;
        if (typeof p.connector !== 'string' || !APP_ID_PATTERN.test(p.connector)) {
            throw new Error('"publishes.connector" must be a lowercase kebab-case id');
        }
        if (!Array.isArray(m.tools) || m.tools.length === 0) {
            throw new Error('"publishes" requires declared "tools" — they are the connector\'s tool list');
        }
    }
    return m;
}
/**
 * The consented facts a changed manifest re-asks about: `uses`,
 * `recommends`, `disclosures`, `formats`, `sandbox`, `publishes`,
 * schedules, the heartbeat, what the agent asks of a model, and each
 * tool's `mutating`, `outbound` and `grantable`. A strict subset applies
 * at once; any addition puts the app in `needs-review`.
 */
export function consentedFacts(manifest) {
    const facts = [];
    for (const u of manifest.uses ?? [])
        facts.push(`uses:${u}`);
    // An image goes wherever the turn goes, including a provider that is
    // not this computer, so what the agent asks of a model is consented.
    const model = manifest.agent?.model;
    if (model) {
        facts.push(`model:${model.kind}:${model.tools ? 'tools' : ''}:${model.vision ? 'images' : ''}`);
    }
    for (const id of manifest.recommends ?? [])
        facts.push(`recommends:${id}`);
    for (const n of manifest.disclosures.network)
        facts.push(`network:${n}`);
    for (const p of manifest.disclosures.pathsOutsideDataRoot)
        facts.push(`path:${p}`);
    for (const f of manifest.formats ?? []) {
        facts.push(`format:${f.id}:${(f.extensions ?? []).join(',')}`);
    }
    if (manifest.sandbox === 'own')
        facts.push('sandbox:own');
    if (manifest.publishes)
        facts.push(`publishes:${manifest.publishes.connector}`);
    for (const s of manifest.contributes?.schedules ?? []) {
        facts.push(`schedule:${s.id}:${s.spec}`);
    }
    if (manifest.contributes?.heartbeat) {
        facts.push(`heartbeat:${manifest.contributes.heartbeat.every}`);
    }
    for (const target of Object.keys(manifest.extends ?? {}))
        facts.push(`extends:${target}`);
    for (const t of manifest.tools ?? []) {
        facts.push(`tool:${t.name}:${t.mutating ? 'mutating' : ''}:${t.outbound ? 'outbound' : ''}:${t.grantable ? `grantable=${t.grantable.capability}` : ''}`);
    }
    return facts.sort();
}
//# sourceMappingURL=app.js.map