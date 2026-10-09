/**
 * The worker thread one scan runs in: it scans the release asset of its
 * `workerData` and posts the result.
 */
import { parentPort, workerData } from 'node:worker_threads';
import { scanAsset, type ScanInput } from './scan.js';

parentPort!.postMessage(await scanAsset(workerData as ScanInput));
