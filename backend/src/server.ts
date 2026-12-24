
import http from 'node:http';
import { config } from './config';
import { createApp } from './app';
import {
  ensureLedgerImmutable,
  ensureStockMovementImmutable,
} from './bootstrap';
import { initRealtime } from './realtime';
import { startImportWorker } from './queue';

async function main() {
  await ensureLedgerImmutable();
  await ensureStockMovementImmutable();

  const server = http.createServer(createApp());
  initRealtime(server, config.corsOrigins);
  startImportWorker();

  server.listen(config.port, () =>
    console.log(`StockRoom API listening on port ${config.port}`),
  );
}

main().catch((err) => {
  console.error('Startup failed:', err);
  process.exit(1);
});
