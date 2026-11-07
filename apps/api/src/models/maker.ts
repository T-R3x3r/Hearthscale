import type { ModelIdentity } from '@hearthscale/contract';

/**
 * Whose artwork a recommended model wears: the maker of the model, not whoever
 * uploaded the file. The rule is the Server's own (`model_identity.rs`): a
 * repository wears its parent's artwork where the Hub declares it a repackaging
 * of that parent under the same name, so a quantizer's copy shows the maker, and
 * a finetune or a copy under another name keeps its own publisher.
 */

export interface HubCard {
  base_model?: string | string[];
  base_model_relation?: string;
  license?: string | string[];
  license_name?: string;
}

const validRepo = (repo: string): boolean =>
  /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(repo) && !repo.includes('..');

/** A repository's name in lower case, without the words that name a format. */
const compact = (name: string): string =>
  name
    .toLowerCase()
    .split(/[^a-z0-9]/)
    .filter((part) => !['gguf', 'mlx', 'awq', 'gptq', 'exl2', 'safetensors', 'onnx'].includes(part))
    .join('');

/** The repository a repository is a repackaging of, where the Hub says so. */
export function parentOf(repo: string, tags: string[], card: HubCard | undefined): string | null {
  const named = [card?.base_model ?? []].flat();
  const bases = new Set(
    [
      ...tags.filter((tag) => tag.startsWith('base_model:')).map((tag) => tag.slice(11)),
      ...named,
    ].filter(validRepo),
  );
  const [base] = bases;
  if (bases.size !== 1 || !base) return null;
  const relation = (kind: string): boolean =>
    card?.base_model_relation === kind ||
    tags.some((tag) => tag.toLowerCase() === `base_model:${kind}:${base}`.toLowerCase());
  if (relation('finetune') || relation('merge')) return null;
  if (relation('adapter')) return base;
  const name = compact(repo.split('/')[1] ?? '');
  const baseName = compact(base.split('/')[1] ?? '');
  return relation('quantized') && baseName !== '' && name.includes(baseName) ? base : null;
}

/** The identity of a repository: its last parent's, read through `read`. */
export async function makerOf(
  repo: string,
  read: (repo: string) => Promise<{ tags?: string[]; cardData?: HubCard }>,
): Promise<ModelIdentity> {
  let current = repo;
  const visited = new Set<string>();
  while (visited.size < 8 && !visited.has(current)) {
    visited.add(current);
    const { tags, cardData } = await read(current);
    const next = parentOf(current, tags ?? [], cardData);
    if (!next) break;
    current = next;
  }
  return { publisher: current.split('/')[0]!, repository: current };
}
