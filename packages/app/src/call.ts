/**
 * `@hearthscale/app/view`: the one runtime part of the package, for a
 * view, which bundles it.
 */
import {
  McpUiMessageResultSchema,
  type App,
  type McpUiDownloadFileRequest,
  type McpUiDownloadFileResult,
  type McpUiMessageRequest,
  type McpUiUpdateModelContextRequest,
} from '@modelcontextprotocol/ext-apps';
import type {
  CallOf,
  MessageOptions,
  ModelContextAnswer,
  ModelContextOptions,
  ViewMethods,
} from './index.ts';

/** An embedded resource whose bytes are a `Blob`, which `ui/download-file`
 *  streams into the file the person picks, at any size. */
export interface BlobResource {
  type: 'resource';
  resource: { uri: string; mimeType?: string; blob: Blob };
}

/** The MCP Apps requests whose params take Hearthscale's own fields, which
 *  the SDK's `App` methods refuse by type: the slot of
 *  `ui/update-model-context`, the target of `ui/message`, and a `Blob` as
 *  the bytes of `ui/download-file`. */
export interface ViewStandardMethods {
  'ui/update-model-context': {
    params: McpUiUpdateModelContextRequest['params'] & {
      _meta?: { 'hearthscale/modelContext'?: ModelContextOptions };
    };
    result: { _meta?: { 'openai/modelContext'?: ModelContextAnswer } };
  };
  'ui/message': {
    params: McpUiMessageRequest['params'] & { _meta?: { 'openai/message'?: MessageOptions } };
    result: { isError?: boolean };
  };
  'ui/download-file': {
    params: { contents: (McpUiDownloadFileRequest['params']['contents'][number] | BlobResource)[] };
    result: McpUiDownloadFileResult;
  };
}

/** The typed call of a view's requests through its `App`. */
export type ViewCall = CallOf<ViewMethods & ViewStandardMethods>;

/**
 * The typed call of every request beyond MCP Apps through a view's `App`,
 * and of the MCP Apps requests that take Hearthscale's own fields: the
 * `hearthscale/*` methods every view may call and the extensions its
 * app's `uses` opens, `openai/resources/write` and `openai/files/open`,
 * and `ViewStandardMethods`; the method's params in, its result out. A
 * refusal rejects with the MCP SDK's `McpError`.
 */
export function hostCall(app: App): ViewCall {
  // The SDK types the requests of the MCP Apps methods alone, with their
  // standard params; these are requests of the same protocol with
  // methods or fields of their own.
  const request = app.request.bind(app) as (
    request: { method: string; params: object },
    schema: typeof McpUiMessageResultSchema,
  ) => Promise<unknown>;
  return ((method: string, params?: object) =>
    request({ method, params: params ?? {} }, McpUiMessageResultSchema)) as ViewCall;
}
