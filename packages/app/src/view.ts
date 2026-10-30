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
import type { ViewExtensionMethods, ViewHostMethods } from '@hearthscale/contract';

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

/** Every request beyond MCP Apps a view sends its host: the methods every
 *  view may call and the extensions its app's `uses` opens, each with its
 *  params and its result. */
export type ViewMethods = ViewHostMethods & ViewExtensionMethods;

/** One request beyond MCP Apps, typed by its method: its params in, its
 *  result out, the params left out where each of them is optional. A
 *  refusal rejects with the MCP SDK's `McpError`, whose message is
 *  `MCP error <code>: ` followed by the host's words. */
export type HostCall = <M extends keyof ViewMethods>(
  method: M,
  ...params: Record<never, never> extends ViewMethods[M]['params']
    ? [params?: ViewMethods[M]['params']]
    : [params: ViewMethods[M]['params']]
) => Promise<ViewMethods[M]['result']>;
