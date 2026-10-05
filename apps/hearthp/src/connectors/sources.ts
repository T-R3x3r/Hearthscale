/**
 * What a view reaches through its source: the `ui://` document and the
 * resources of the MCP servers behind it, the app's own `mcp` servers
 * when an app of that id names them, else the connector of that id; and
 * the files a person opened in that app, which the host itself serves.
 */
import type { ReadResourceResult } from '@modelcontextprotocol/sdk/types.js';
import type { ResourceWrite, ResourceWriteResult } from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import { Refusal, refusing } from '../authority/principals.ts';
import type { ViewInstance } from '../authority/tokens.ts';
import { FILE_SCHEME } from '../surfaces/opens.ts';
import type { AppServers } from './apps.ts';
import type { ConnectorSupervisor } from './connectors.ts';
import type { OpenedFiles } from './files.ts';
import type { McpView } from './server.ts';

interface McpSourcesOptions {
  catalogue: AppCatalogue;
  appServers: AppServers;
  connectors: ConnectorSupervisor;
  files: OpenedFiles;
}

export class McpSources {
  constructor(private readonly options: McpSourcesOptions) {}

  /** The app of the id when it names `mcp` servers. */
  private appOf(source: string): { name: string } | null {
    const manifest = this.options.catalogue.manifest(source);
    return manifest?.mcp ? manifest : null;
  }

  /** A `ui://` view the source serves, titled with the name a person
   *  knows the source by; null when it serves none. */
  async view(source: string, uri: string): Promise<(McpView & { title: string }) | null> {
    const app = this.appOf(source);
    const { appServers, connectors } = this.options;
    const view = app ? await appServers.view(source, uri) : await connectors.view(source, uri);
    const title = app?.name ?? connectors.configOf(source)?.name;
    return view && title ? { ...view, title } : null;
  }

  /** Whether the app's own package serves the tool from a bundled MCP
   *  server, which runs inside the environment the person accepted. */
  bundles(app: string, name: string): boolean {
    return this.appOf(app) !== null && this.options.appServers.bundles(app, name);
  }

  /** One `resources/read` of a view of the source: an opened file of
   *  the source, else a resource its servers serve, with `_meta` the
   *  view sent. */
  read(source: string, uri: string, meta?: Record<string, unknown>): Promise<ReadResourceResult> {
    if (uri.startsWith(FILE_SCHEME)) return this.options.files.read(source, uri, meta);
    return refusing('not-found', () =>
      this.appOf(source)
        ? this.options.appServers.read(source, uri, meta)
        : this.options.connectors.read(source, uri, meta),
    );
  }

  /** `openai/resources/write` of a view: an opened file of its app. */
  write(view: ViewInstance, params: ResourceWrite): Promise<ResourceWriteResult> {
    if (!params.uri.startsWith(FILE_SCHEME)) {
      throw new Refusal(
        'refused',
        `${params.uri} is no opened file; only an opened file is written`,
      );
    }
    return this.options.files.write(view, params);
  }

  /** `resources/subscribe` of a view: an opened file of its app. */
  subscribe(view: ViewInstance, uri: string): Promise<void> {
    if (!uri.startsWith(FILE_SCHEME)) {
      throw new Refusal('refused', `${uri} is no opened file; only an opened file is watched`);
    }
    return this.options.files.subscribe(view, uri);
  }

  unsubscribe(view: ViewInstance, uri: string): void {
    this.options.files.unsubscribe(view, uri);
  }

  /** The path of the opened file a view's tool input names, as JSON,
   *  which the calls the view makes to its app's MCP server carry. */
  pathOf(app: string, argumentsText: string): string | null {
    return this.options.files.pathIn(app, argumentsText);
  }
}
