/**
 * The default permission policy: silent reads, consented mutations. The one
 * durable exception is a file write inside a user-granted folder — outbound
 * and other mutating calls always ask.
 */
import { resolve } from 'node:path';
import type { FolderGrants } from './grants.ts';
import type { PermissionPolicy } from './types.ts';

/** The tools whose file writes a folder grant may cover. Shell commands
 *  and MCP writes never gain a durable allow. */
const GRANTABLE = new Set(['write', 'edit']);

export function filePolicy(grants: FolderGrants): PermissionPolicy {
  return {
    async decide(tool, args) {
      if (!tool.mutating) return 'allow';
      if (GRANTABLE.has(tool.definition.name)) {
        const { path } = args as { path?: unknown };
        if (typeof path === 'string' && grants.allows(resolve(path))) return 'allow';
      }
      return 'ask';
    },
  };
}
