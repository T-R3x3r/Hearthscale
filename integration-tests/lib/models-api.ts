/**
 * A stand-in for the model question of Hearthscale's api, served on loopback,
 * so a run of the suites needs no network for the list of models. It answers
 * every question with the rows of `fixtures/models-answer.json`, and a test can
 * make it fail or change the answer.
 */
import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ANSWER_FILE = join(
  fileURLToPath(new URL('..', import.meta.url)),
  'fixtures',
  'models-answer.json',
);

export interface StandInRow {
  id: string;
  name: string;
  role: string;
  engine: string;
  source: { type: string; repo: string; revision: string };
  files: { path: string; part: string; sizeBytes: number; sha256: string }[];
  [field: string]: unknown;
}

export interface StandInAnswer {
  version: string;
  kinds: Record<string, StandInRow[]>;
  firstInstall: { role: string; id: string; ticked: boolean }[];
  contextTokens: number;
  usualParts: {
    family: string;
    role: string;
    repo: string;
    path: string;
    revision: string;
    sizeBytes: number;
    sha256: string;
    license?: { name: string; commercial: boolean };
  }[];
}

export const fixedAnswer = (): StandInAnswer =>
  JSON.parse(readFileSync(ANSWER_FILE, 'utf8')) as StandInAnswer;

export class ModelsApi {
  /** What the next question is answered with; none answers 503. */
  answer: StandInAnswer | null = fixedAnswer();
  /** Every question it took, as its body. */
  readonly asked: Record<string, unknown>[] = [];
  private server: HttpServer | null = null;
  url = '';

  async start(): Promise<this> {
    const server = createServer((req, res) => {
      if (req.method !== 'POST' || req.url !== '/api/models/recommend') {
        res.writeHead(404).end();
        return;
      }
      let body = '';
      req.on('data', (chunk: Buffer) => (body += chunk.toString('utf8')));
      req.on('end', () => {
        this.asked.push(JSON.parse(body) as Record<string, unknown>);
        if (!this.answer) {
          res.writeHead(503).end();
          return;
        }
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(this.answer));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    server.unref();
    this.server = server;
    this.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    return this;
  }

  async close(): Promise<void> {
    await new Promise((resolve) => this.server?.close(resolve));
  }
}

let shared: Promise<ModelsApi> | null = null;

/** The stand-in the suites' Servers ask unless a test names its own. */
export const sharedModelsApi = (): Promise<ModelsApi> => (shared ??= new ModelsApi().start());
