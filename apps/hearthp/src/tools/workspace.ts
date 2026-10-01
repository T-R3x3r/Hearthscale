/**
 * The `workspace_open` tool: an app's surface opens beside the
 * conversation, in the window that shows it. It reaches that window alone,
 * touches no file and no network, and runs at every level.
 */
import type { Workspaces } from '../surfaces/workspace.ts';
import { stringArg, text, type CoreTool } from './types.ts';

export function workspaceOpenTool(workspaces: Workspaces): CoreTool {
  return {
    title: 'Open an app',
    definition: {
      name: 'workspace_open',
      description:
        'Opens a surface of an installed app beside this conversation, in the window that shows it: in a new tile, or as a tab of the next tile when the window already holds four. Name the app and the surface by their ids. The turn block lists what the window shows with those ids, and a name that cannot open answers the surfaces that can.',
      parameters: {
        type: 'object',
        properties: {
          app: { type: 'string', description: 'The id of the app' },
          surface: { type: 'string', description: 'The id of the surface the app declares' },
        },
        required: ['app', 'surface'],
      },
    },
    declared: {},
    mutating: false,
    outbound: false,
    target: () => null,
    async body(args, run) {
      const from = run.context.authoritySession ?? run.context.session;
      if (!from) throw new Error('workspace_open runs inside a conversation');
      return text(workspaces.open(from, stringArg(args, 'app'), stringArg(args, 'surface')));
    },
  };
}
