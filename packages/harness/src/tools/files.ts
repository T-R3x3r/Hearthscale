/**
 * The file tools: silent reads, consented writes — the permission posture
 * in tool form. Reads answer questions about the user's own data with zero
 * setup; the write is mutating and always passes the consent gate unless a
 * folder grant covers it.
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Tool } from '../types.ts';

/** Reads larger than this are cut; the model is told. */
const READ_LIMIT = 64_000;

const listDir: Tool = {
  definition: {
    name: 'list_dir',
    description: 'Lists the files and folders inside a directory on this computer.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Absolute path of the directory.' },
      },
      required: ['path'],
    },
  },
  mutating: false,
  async execute(args) {
    const { path } = args as { path: string };
    const entries = await readdir(resolve(path), { withFileTypes: true });
    if (!entries.length) return '(empty directory)';
    return entries
      .map((e) => (e.isDirectory() ? `${e.name}/` : e.name))
      .sort()
      .join('\n');
  },
};

const readFileTool: Tool = {
  definition: {
    name: 'read_file',
    description: 'Reads a text file on this computer.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Absolute path of the file.' },
      },
      required: ['path'],
    },
  },
  mutating: false,
  async execute(args) {
    const { path } = args as { path: string };
    const text = await readFile(resolve(path), 'utf8');
    return text.length > READ_LIMIT
      ? `${text.slice(0, READ_LIMIT)}\n… (cut after ${READ_LIMIT} characters)`
      : text;
  },
};

const writeFileTool: Tool = {
  definition: {
    name: 'write_file',
    description: 'Writes a text file on this computer, replacing it if it exists.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Absolute path of the file.' },
        content: { type: 'string', description: 'The full file content.' },
      },
      required: ['path', 'content'],
    },
  },
  mutating: true,
  async execute(args) {
    const { path, content } = args as { path: string; content: string };
    const target = resolve(path);
    await writeFile(target, content);
    return `wrote ${content.length} characters to ${target}`;
  },
};

export const fileTools: Tool[] = [listDir, readFileTool, writeFileTool];
