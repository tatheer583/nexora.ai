import { parentPort, workerData } from 'node:worker_threads';
import { renderLocal } from './deliverables';
parentPort!.postMessage(renderLocal(workerData));
