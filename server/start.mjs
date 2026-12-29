import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';

import { createApiHandler } from './api.mjs';
import { loadConfig, loadDotEnv } from './config.mjs';

const projectRoot = resolve(fileURLToPath(new URL('../', import.meta.url)));

loadDotEnv(resolve(projectRoot, '.env'));

const config = loadConfig();
const apiHandler = createApiHandler(config);
const vite = await createViteServer({
  root: projectRoot,
  configFile: false,
  server: {
    middlewareMode: true,
    hmr: false
  },
  appType: 'spa'
});

const server = createServer((request, response) => {
  apiHandler(request, response, () => {
    vite.middlewares(request, response, error => {
      if (error) {
        response.statusCode = 500;
        response.end('Internal Server Error');
      }
    });
  });
});

server.listen(config.port, config.host, () => {
  console.log(`Archi Viewer backend listening on http://${config.host}:${config.port}`);
  console.log(`Model cache: ${config.cacheDir} (TTL ${config.cacheTtlSeconds}s)`);
});

async function shutdown() {
  server.close();
  await vite.close();
}

globalThis.process.once('SIGINT', shutdown);
globalThis.process.once('SIGTERM', shutdown);
