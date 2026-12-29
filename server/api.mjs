import { createModelService, ModelServiceError } from './model-service.mjs';

export function createApiHandler(config, service = createModelService(config)) {
  return async function apiHandler(request, response, next = () => {}) {
    const requestUrl = new URL(request.url || '/', 'http://localhost');

    if (!requestUrl.pathname.startsWith('/api/')) {
      next();
      return;
    }

    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');

    if (request.method !== 'GET') {
      sendJson(response, 405, {
        error: { code: 'METHOD_NOT_ALLOWED', message: 'Only GET requests are supported.' }
      });
      return;
    }

    try {
      const segments = requestUrl.pathname.split('/').filter(Boolean).map(decodeURIComponent);

      if (segments.length === 2 && segments[1] === 'health') {
        sendJson(response, 200, { status: 'ok' });
        return;
      }

      if (segments.length === 2 && segments[1] === 'config') {
        sendJson(response, 200, {
          gitlab: {
            baseUrl: config.gitlab.baseUrl,
            apiVersion: config.gitlab.apiVersion,
            configured: Boolean(config.gitlab.token)
          },
          cache: { ttlSeconds: config.cacheTtlSeconds }
        });
        return;
      }

      if (segments.length === 2 && segments[1] === 'models') {
        sendJson(response, 200, { models: await service.listModels() });
        return;
      }

      if (segments[1] !== 'models' || !segments[2]) {
        sendJson(response, 404, {
          error: { code: 'NOT_FOUND', message: 'API endpoint was not found.' }
        });
        return;
      }

      const modelId = segments[2];

      if (segments.length === 3) {
        sendJson(response, 200, { model: await service.getModel(modelId) });
        return;
      }

      if (segments.length === 4 && segments[3] === 'views') {
        sendJson(response, 200, { views: await service.listViews(modelId) });
        return;
      }

      if (segments.length === 5 && segments[3] === 'views') {
        sendJson(response, 200, await service.getViewDetail(modelId, segments[4]));
        return;
      }

      if (segments.length === 4 && segments[3] === 'exchange.xml') {
        const xml = await service.getExchangeXml(modelId);

        response.statusCode = 200;
        response.setHeader('Content-Type', 'application/xml; charset=utf-8');
        response.end(xml);
        return;
      }

      if (segments.length === 6 && segments[3] === 'elements' && segments[5] === 'external-view') {
        sendJson(response, 200, await service.getExternalView(modelId, segments[4]));
        return;
      }

      sendJson(response, 404, {
        error: { code: 'NOT_FOUND', message: 'API endpoint was not found.' }
      });
    } catch (error) {
      const statusCode = error instanceof ModelServiceError ? error.statusCode : 500;
      const code = error instanceof ModelServiceError ? error.code : 'INTERNAL_ERROR';
      const message = error instanceof ModelServiceError ? error.message : 'The server could not process this request.';

      if (!(error instanceof ModelServiceError)) {
        console.error('API request failed:', error);
      }

      sendJson(response, statusCode, { error: { code, message } });
    }
  };
}

function sendJson(response, statusCode, value) {
  response.statusCode = statusCode;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.end(JSON.stringify(value));
}
