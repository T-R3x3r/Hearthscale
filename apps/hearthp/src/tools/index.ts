/**
 * The core tool set an agent names in `agent.tools`, in a fixed order.
 * A name the core does not implement yet is left out of the set, so a
 * manifest written for a later release still runs with what exists.
 */
import type { Fence } from '../env/fence.ts';
import { bashTool } from './bash.ts';
import { editTool } from './edit.ts';
import { findTool } from './find.ts';
import { grepTool } from './grep.ts';
import { readTool } from './read.ts';
import type { CoreTool } from './types.ts';
import { writeTool } from './write.ts';

export function coreTools(names: readonly string[], fence: Fence | null): CoreTool[] {
  const wanted = new Set(names);
  const all: CoreTool[] = [readTool, writeTool, editTool, findTool, grepTool, bashTool(fence)];
  return all.filter((tool) => wanted.has(tool.definition.name));
}
