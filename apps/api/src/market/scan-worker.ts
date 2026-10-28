/**
 * The worker thread one scan runs in: it scans the release asset of its
 * `workerData` in the scratch folder the parent made, and posts the
 * result.
 */
import { parentPort, workerData } from 'node:worker_threads';
import { scanAsset, type ScanInput } from './scan.js';

const { scratch, ...input } = workerData as ScanInput & { scratch: string };
parentPort!.postMessage(await scanAsset(scratch, input));
