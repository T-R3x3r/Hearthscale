/**
 * The types a view imports: the `hearthscale/*` extensions and
 * `openai/files/open`, which it calls through its MCP Apps `App`, each
 * answered only when its app names the method's entry in `uses`, and the
 * notifications the host sends it. The host lists what the view may call
 * in `getHostCapabilities().experimental.hearthscale`.
 */
import type { ViewExtensionMethod, ViewExtensionMethods } from '@hearthscale/contract';

export type {
  HearthscaleHostCapability,
  ViewExtension,
  ViewExtensionMethod,
  ViewExtensionMethods,
  ViewExtensionNotification,
} from '@hearthscale/contract';

/** One extension call, typed by its method: the request's params in, its
 *  result out. A refusal rejects with the host's words. */
export type ViewExtensionCall = <M extends ViewExtensionMethod>(
  method: M,
  params: ViewExtensionMethods[M]['params'],
) => Promise<ViewExtensionMethods[M]['result']>;
