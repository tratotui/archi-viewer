import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const workspaceRoot = resolve(fileURLToPath(new URL('../', import.meta.url)));

function parseJsonEnv(name, fallback, env) {
  const value = env[name];

  if (!value) return fallback;

  try {
    return JSON.parse(value);
  } catch {
    throw new Error(`${name} must contain valid JSON.`);
  }
}

function positiveNumber(value, fallback, name) {
  if (value === undefined || value === '') return fallback;

  const number = Number(value);

  if (!Number.isFinite(number) || number <= 0) {
    throw new Error(`${name} must be a positive number.`);
  }

  return number;
}

export function loadConfig(env = globalThis.process.env) {
  const sources = parseJsonEnv('ARCHI_MODEL_CATALOG_JSON', [
    {
      id: 'archisurance',
      name: 'Archisurance',
      source: {
        kind: 'local',
        path: 'singlefile-repo.archimate'
      }
    }
  ], env);

  if (!Array.isArray(sources)) {
    throw new Error('ARCHI_MODEL_CATALOG_JSON must be a JSON array.');
  }

  const seenIds = new Set();

  sources.forEach(source => {
    if (!source || typeof source.id !== 'string' || !source.id.trim()) {
      throw new Error('Every model source must have a non-empty string id.');
    }

    if (seenIds.has(source.id)) {
      throw new Error(`Duplicate model source id "${source.id}".`);
    }

    seenIds.add(source.id);
  });

  return {
    host: env.ARCHI_HOST || '127.0.0.1',
    port: positiveNumber(env.ARCHI_PORT, 4173, 'ARCHI_PORT'),
    workspaceRoot: resolve(env.ARCHI_WORKSPACE_ROOT || workspaceRoot),
    modelRoot: resolve(env.ARCHI_MODEL_ROOT || resolve(workspaceRoot, 'examples-archi-files')),
    cacheDir: resolve(env.ARCHI_CACHE_DIR || resolve(workspaceRoot, '.cache/archimate-models')),
    cacheTtlSeconds: positiveNumber(env.ARCHI_CACHE_TTL_SECONDS, 3600, 'ARCHI_CACHE_TTL_SECONDS'),
    sources,
    gitlab: {
      baseUrl: (env.GITLAB_BASE_URL || 'https://gitlab.com').replace(/\/+$/, ''),
      apiVersion: (env.GITLAB_API_VERSION || 'v4').replace(/^\/|\/$/g, ''),
      token: env.GITLAB_TOKEN || ''
    }
  };
}

export function loadDotEnv(filePath) {
  if (typeof globalThis.process.loadEnvFile !== 'function') return;

  try {
    globalThis.process.loadEnvFile(filePath);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}
