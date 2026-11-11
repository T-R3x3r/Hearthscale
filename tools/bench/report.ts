/**
 * Writes the HTML report of a run beside its JSONL, against a baseline run
 * when one is named.
 */
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { writeReport } from './lib/report.ts';

const { values, positionals } = parseArgs({
  options: { baseline: { type: 'string' } },
  allowPositionals: true,
});
if (positionals.length !== 1)
  throw new Error('usage: report.ts <run.jsonl> [--baseline <run.jsonl>]');
console.log(writeReport(resolve(positionals[0]!), values.baseline && resolve(values.baseline)));
