/**
 * `@hearthscale/app/view`: the one runtime part of the package, for a
 * view, which bundles it.
 */
import { McpUiMessageResultSchema, type App } from '@modelcontextprotocol/ext-apps';
import type { ViewExtensionCall } from './index.ts';

/**
 * The typed call of the `hearthscale/*` extensions and `openai/files/open`
 * through a view's `App`: the method's params in, its result out. A
 * refusal rejects with the MCP SDK's `McpError`.
 */
export function extensionCall(app: App): ViewExtensionCall {
  // The SDK types the requests of the MCP Apps methods alone; an
  // extension is a request of the same protocol with a method of its own.
  const request = app.request.bind(app) as (
    request: { method: string; params: object },
    schema: typeof McpUiMessageResultSchema,
  ) => Promise<unknown>;
  return (method, params) =>
    request({ method, params }, McpUiMessageResultSchema) as ReturnType<ViewExtensionCall>;
}
