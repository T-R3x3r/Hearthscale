/**
 * The MCP servers behind a view's source: the app's own `mcp` servers
 * when an app of that id names them, else the connector of that id. A view
 * reads its `ui://` document and its resources from them.
 */
import type { ReadResourceResult } from '@modelcontextprotocol/sdk/types.js';
import type { AppCatalogue } from '../apps/catalogue.ts';
import type { AppServers } from './apps.ts';
import type { ConnectorSupervisor } from './connectors.ts';
import type { McpView } from './server.ts';

interface McpSourcesOptions {
  catalogue: AppCatalogue;
  appServers: AppServers;
  connectors: ConnectorSupervisor;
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

  /** One `resources/read` on the source's servers. */
  read(source: string, uri: string, meta?: Record<string, unknown>): Promise<ReadResourceResult> {
    return this.appOf(source)
      ? this.options.appServers.read(source, uri, meta)
      : this.options.connectors.read(source, uri, meta);
  }
}
