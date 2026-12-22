import 'dotenv/config';
import express from 'express';
import { fileURLToPath } from 'node:url';
import { createHallServer } from './app.js';
import { loadConfig } from './config.js';

const { app, httpServer } = createHallServer(loadConfig());
if (process.env.NODE_ENV === 'production') {
  const dist = fileURLToPath(new URL('../dist', import.meta.url));
  app.use(express.static(dist));
  app.get('/{*path}', (req, res) => res.sendFile(`${dist}/index.html`));
} else {
  const { createServer } = await import('vite');
  const vite = await createServer({
    server: { middlewareMode: true, hmr: { server: httpServer } },
    appType: 'spa',
  });
  app.use(vite.middlewares);
}
const port = Number(process.env.PORT || 3000);
httpServer.listen(port, process.env.HOST || '0.0.0.0', () =>
  console.log(`The Gathering Hall is open at http://localhost:${port}`),
);
