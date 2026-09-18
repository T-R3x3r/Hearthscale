/** The session API major. A peer on another major is told so and fails
 *  visibly; `GET /hello` answers it before authentication. */
export const PLATFORM_API = 1;
/** Marker an image tool result uses to hand surfaces an artifact name;
 *  the image is served on `GET /session/:id/file/:name`. */
export const IMAGE_MARKER = /^\[image:([a-z0-9]+\.[a-z0-9]{1,8})\]$/;
export function imageMarker(name) {
    return `[image:${name}]`;
}
/** The entry kinds that hang in the branch tree and move the leaf; every
 *  other kind — title, filing, settings, leaf, part, description — sits
 *  beside it. */
const TREE_ENTRY_TYPES = new Set([
    'user',
    'assistant',
    'consent',
    'tool_result',
    'compaction',
    'app',
    'repair',
]);
export function isTreeEntry(entry) {
    return TREE_ENTRY_TYPES.has(entry.type);
}
//# sourceMappingURL=platform.js.map