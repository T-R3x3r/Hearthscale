/**
 * What a file the agent wrote is drawn as: the mark its card wears and the
 * panel a click on it opens. One extension has one renderer — the `preview`
 * panel draws what the files panel cannot, and the files panel's own viewer
 * takes the rest — so an extension appears in exactly one of the two maps,
 * and one in neither gets no card at all.
 */
import type { ArtifactKind } from '@hearthscale/ui';

/** Drawn by the `preview` panel: markdown, a table, and the two renderers a
 *  fence already uses. */
const PREVIEWED: Record<string, ArtifactKind> = {
  '.md': 'doc',
  '.csv': 'table',
  '.mermaid': 'diagram',
  '.vega-lite': 'chart',
};

/** Drawn by the files panel's viewer, which Chromium serves natively. */
const NATIVE: Record<string, ArtifactKind> = {
  '.svg': 'image',
  '.png': 'image',
};

/** The map's entry for a path. The keys carry their dot and are matched
 *  against the whole tail, because `.vega-lite` holds one of its own. */
function claimed(map: Record<string, ArtifactKind>, path: string): ArtifactKind | null {
  const lower = path.toLowerCase();
  const ext = Object.keys(map).find((key) => lower.endsWith(key));
  return ext ? map[ext] : null;
}

/** The mark for a written file, or null when nothing renders it. */
export function artifactKind(path: string): ArtifactKind | null {
  return claimed(PREVIEWED, path) ?? claimed(NATIVE, path);
}

/** What the `preview` panel draws for the file it holds; null means the
 *  files panel's viewer opens it instead. */
export function previewKind(path: string): ArtifactKind | null {
  return claimed(PREVIEWED, path);
}
