/**
 * The types a view imports: the methods every view may call
 * (`ViewHostMethods`), the `hearthscale/*` extensions and
 * `openai/files/open`, which it calls through its MCP Apps `App`, each
 * answered only when its app names the method's entry in `uses`, the
 * notifications the host sends it, the keys the host adds to the host
 * context, the `_meta` of the standard messages, and the tool input of a
 * view that opens a file (`FileInput`). The host lists what
 * the view may call in `getHostCapabilities().experimental.hearthscale`.
 */
import type { ViewExtensionMethod, ViewExtensionMethods } from '@hearthscale/contract';

export type {
  ContentBlockMeta,
  FileInput,
  HearthscaleHostCapability,
  MessageOptions,
  ModelContextAnswer,
  ModelContextOptions,
  ResourcePath,
  ResourceReadOptions,
  ResourceVersion,
  ViewExtension,
  ViewExtensionMethod,
  ViewExtensionMethods,
  ViewExtensionNotification,
  ViewHostContext,
  ViewHostMethods,
} from '@hearthscale/contract';

/** One extension call, typed by its method: the request's params in, its
 *  result out. A refusal rejects with the MCP SDK's `McpError`, whose
 *  message is `MCP error <code>: ` followed by the host's words. */
export type ViewExtensionCall = <M extends ViewExtensionMethod>(
  method: M,
  params: ViewExtensionMethods[M]['params'],
) => Promise<ViewExtensionMethods[M]['result']>;
