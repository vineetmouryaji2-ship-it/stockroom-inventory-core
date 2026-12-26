import { Queue, Worker } from 'bullmq';
import { config } from './config';
import { processImportJob } from './importer';

function connection() {
  const url = new URL(config.redisUrl);
  const isTls = url.protocol === 'rediss:';

  if (url.protocol !== 'redis:' && !isTls) {
    throw new Error(`Unsupported Redis protocol: ${url.protocol}`);
  }

  return {
    host: url.hostname,
    port: Number(url.port || (isTls ? 6380 : 6379)),
    username: url.username ? decodeURIComponent(url.username) : undefined,
    password: url.password ? decodeURIComponent(url.password) : undefined,
    ...(isTls ? { tls: {} } : {}),
    maxRetriesPerRequest: null as null,
  };
}

let queue: Queue | null = null;

export function getImportQueue(): Queue {
  if (!queue) {
    queue = new Queue('imports', { connection: connection() });
    queue.on('error', (err) => console.error('Queue error:', err.message));
  }
  return queue;
}

const withTimeout = <T>(promise: Promise<T>, ms: number): Promise<T> =>
  Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error('timeout')), ms)
    ),
  ]);

export async function enqueueImport(jobId: string) {
  await withTimeout(
    getImportQueue().add(
      'import',
      { jobId },
      { removeOnComplete: 100, removeOnFail: 100 }
    ),
    3000
  );
}

export async function pingRedis(): Promise<'ok' | 'unavailable'> {
  try {
    await withTimeout(getImportQueue().waitUntilReady(), 1500);
    return 'ok';
  } catch {
    return 'unavailable';
  }
}

export function startImportWorker() {
  const worker = new Worker(
    'imports',
    async (job) => processImportJob(job.data.jobId as string),
    {
      connection: connection(),
      concurrency: 1,
    }
  );

  worker.on('error', (err) => console.error('Worker error:', err.message));
  worker.on('failed', (job, err) =>
    console.error(`Import job ${job?.id} failed:`, err.message)
  );

  return worker;
}