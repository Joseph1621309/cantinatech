import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { errorHandler } from './src/backend/middlewares/auth.ts';
import { createApiRouter } from './src/backend/routes/apiRouter.ts';
import { realtimeHub } from './src/backend/ws/realtime.ts';
import { getDb } from './src/database/connection.ts';
import { runMigrations } from './src/database/migrations.ts';
import { seedDatabase } from './src/database/seed.ts';

async function startServer() {
  const db = getDb();
  runMigrations(db);
  seedDatabase(db);

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.use('/api/v1', createApiRouter(db));

  // Healthcheck
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'CantinaTech' });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Endpoint não encontrado.' } });
  });

  app.use(errorHandler);

  const server = http.createServer(app);
  realtimeHub.attach(server);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server },
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT || 3000);
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`CantinaTech server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CantinaTech server:', err);
  process.exit(1);
});
