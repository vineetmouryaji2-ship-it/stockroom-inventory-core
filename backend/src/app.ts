import express from 'express';
import cors from 'cors';
import { config } from './config';
import { prisma } from './db';
import { errorHandler, wrap } from './errors';
import { requireAuth } from './auth';
import { pingRedis } from './queue';
import authRoutes from './routes/auth';
import organisationRoutes from './routes/organisation';
import itemRoutes from './routes/items';
import ledgerRoutes from './routes/ledger';
import receivingRoutes from './routes/receiving';
import purchaseOrderRoutes from './routes/purchase-orders';
import transferRoutes from './routes/transfers';
import countRoutes from './routes/counts';
import importRoutes from './routes/imports';
import summaryRoutes from './routes/summary';
import movementRoutes from './routes/movements';

export function createApp() {
  const app = express();
  app.use(cors({ origin: config.corsOrigins }));
  app.use(express.json({ limit: '6mb' }));

  app.get(
    '/health',
    wrap(async (_req, res) => {
      let database = 'ok';
      try {
        await prisma.$queryRaw`SELECT 1`;
      } catch {
        database = 'unavailable';
      }
      const redis = await pingRedis();
      res.status(database === 'ok' ? 200 : 503).json({ status: database === 'ok' ? 'ok' : 'degraded', database, redis });
    }),
  );

  app.use('/api/auth', authRoutes);
  app.use('/api', requireAuth);
  app.use('/api/summary', summaryRoutes);
  app.use('/api/organisation', organisationRoutes);
  app.use('/api/items', itemRoutes);
  app.use('/api/ledger', ledgerRoutes);
  app.use('/api/movements', movementRoutes);
  app.use('/api/receiving', receivingRoutes);
  app.use('/api/purchase-orders', purchaseOrderRoutes);
  app.use('/api/transfers', transferRoutes);
  app.use('/api/counts', countRoutes);
  app.use('/api/imports', importRoutes);
  app.use((_req, res) => res.status(404).json({ error: 'Not found' }));
  app.use(errorHandler);
  return app;
}
