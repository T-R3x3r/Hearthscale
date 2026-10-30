/**
 * `@hearthscale/app/view`: the one runtime part of the package, for a
 * view, which bundles it.
 */
import { McpUiMessageResultSchema, type App } from '@modelcontextprotocol/ext-apps';
import type { HostCall } from './index.ts';

/**
 * The typed call of every request beyond MCP Apps through a view's `App`:
 * the `hearthscale/*` methods every view may call and the extensions its
 * app's `uses` opens, `openai/resources/write` and `openai/files/open`;
 * the method's params in, its result out. A refusal rejects with the MCP
 * SDK's `McpError`.
 */
export function hostCall(app: App): HostCall {
  // The SDK types the requests of the MCP Apps methods alone; these are
  // requests of the same protocol with methods of their own.
  const request = app.request.bind(app) as (
    request: { method: string; params: object },
    schema: typeof McpUiMessageResultSchema,
  ) => Promise<unknown>;
  return ((method: string, params?: object) =>
    request({ method, params: params ?? {} }, McpUiMessageResultSchema)) as HostCall;
}
