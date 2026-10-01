/**
 * The core tool set, in a fixed order, filtered to the names an agent
 * lists in `agent.tools`.
 */
import type { Fence } from '../env/fence.ts';
import type { Jobs } from '../models/jobs.ts';
import type { ModelRegistry } from '../models/registry.ts';
import type { Capabilities } from '../capabilities/index.ts';
import { helperTools, type HelperDeps } from '../session/helpers.ts';
import type { Processes } from '../harness/processes.ts';
import type { Workspaces } from '../surfaces/workspace.ts';
import { askTool } from './ask.ts';
import { bashTools } from './bash.ts';
import { bridgeTools, type Suggest } from './bridge.ts';
import { editTool } from './edit.ts';
import { findTool } from './find.ts';
import { generateTool } from './generate.ts';
import { grepTool } from './grep.ts';
import { readTool } from './read.ts';
import type { CoreTool } from './types.ts';
import { workspaceOpenTool } from './workspace.ts';
import { writeTool } from './write.ts';

interface CoreToolDeps {
  fence: Fence;
  processes: Processes;
  jobs: Jobs;
  models: ModelRegistry;
  helpers: HelperDeps;
  capabilities: Capabilities;
  suggest: Suggest;
  workspaces: Workspaces;
}

export function coreTools(names: readonly string[], deps: CoreToolDeps): CoreTool[] {
  const wanted = new Set(names);
  const all: CoreTool[] = [
    readTool,
    writeTool,
    editTool,
    findTool,
    grepTool,
    ...bashTools(deps.fence, deps.processes),
    generateTool(deps.jobs, deps.models),
    ...helperTools(deps.helpers),
    askTool,
    ...bridgeTools(deps.capabilities, deps.suggest),
    workspaceOpenTool(deps.workspaces),
  ];
  return all.filter((tool) => wanted.has(tool.definition.name));
}
