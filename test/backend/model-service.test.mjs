import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { test } from 'node:test';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { zipSync } from 'fflate';

import { createApiHandler } from '../../server/api.mjs';
import { loadConfig } from '../../server/config.mjs';
import { createModelService, ModelServiceError } from '../../server/model-service.mjs';

const projectRoot = resolve(new URL('../..', import.meta.url).pathname);
const fixturePath = resolve(projectRoot, 'examples-archi-files/singlefile-repo.archimate');

function testConfig(overrides = {}) {
  return {
    modelRoot: resolve(projectRoot, 'examples-archi-files'),
    cacheDir: resolve(projectRoot, '.cache/test-models'),
    cacheTtlSeconds: 60,
    gitlab: { baseUrl: 'https://gitlab.example', apiVersion: 'v4', token: '' },
    sources: [
      {
        id: 'fixture',
        name: 'Test model',
        source: { kind: 'local', path: 'singlefile-repo.archimate' }
      }
    ],
    ...overrides
  };
}

test('server config reads GitLab and cache settings without exposing the token', () => {
  const config = loadConfig({
    GITLAB_TOKEN: 'secret-token',
    GITLAB_BASE_URL: 'https://gitlab.example/',
    ARCHI_CACHE_TTL_SECONDS: '90',
    ARCHI_MODEL_CATALOG_JSON: '[]'
  });

  assert.equal(config.gitlab.token, 'secret-token');
  assert.equal(config.gitlab.baseUrl, 'https://gitlab.example');
  assert.equal(config.cacheTtlSeconds, 90);
  assert.deepEqual(config.sources, []);
});

test('model service lists views and returns view nodes with element and relation details', async () => {
  const service = createModelService(testConfig());
  const models = await service.listModels();

  assert.equal(models.length, 1);
  assert.ok(models[0].counts.views > 0);

  const views = await service.listViews('fixture');
  const detail = await service.getViewDetail('fixture', views[0].identifier);

  assert.ok(detail.view.nodes.length > 0);
  assert.ok(detail.view.elements.length > 0);
  assert.ok(Array.isArray(detail.view.relationships));
  assert.ok(detail.view.nodes[0].identifier);
});

test('local model paths cannot escape the configured model root', async () => {
  const service = createModelService(testConfig({
    sources: [
      { id: 'escape', source: { kind: 'local', path: '../outside.archimate' } }
    ]
  }));

  await assert.rejects(service.getModel('escape'), error =>
    error instanceof ModelServiceError && error.code === 'INVALID_MODEL_PATH'
  );
});

test('GitLab requests use the configured token and API version', async () => {
  const nativeXml = await readFile(fixturePath, 'utf8');
  const cacheDir = await mkdtemp(resolve(tmpdir(), 'archi-viewer-gitlab-file-'));
  let request;
  const config = testConfig({
    cacheDir,
    gitlab: { baseUrl: 'https://gitlab.example', apiVersion: 'v4', token: 'server-secret' },
    sources: [
      {
        id: 'remote',
        source: {
          kind: 'gitlab',
          project: 'group/model',
          ref: 'main',
          filePath: 'model.archimate'
        }
      }
    ]
  });
  const service = createModelService(config, {
    fetch: async (url, options) => {
      request = { url, options };

      return { ok: true, text: async () => nativeXml };
    }
  });

  try {
    const model = await service.getModel('remote');

    assert.ok(model.counts.views > 0);
    assert.match(request.url, /\/api\/v4\/projects\/group%2Fmodel\/repository\/files\/model\.archimate\/raw\?ref=main$/);
    assert.equal(request.options.headers['PRIVATE-TOKEN'], 'server-secret');
  } finally {
    await rm(cacheDir, { recursive: true, force: true });
  }
});

test('coArchi v1 GRAFICO repositories are assembled and rendered from the GitLab archive', async () => {
  const archive = zipSync(Object.fromEntries(Object.entries({
    'sample-main/model/folder.xml': '<archimate:ArchimateModel xmlns:archimate="http://www.archimatetool.com/archimate" id="grafico-model" name="GRAFICO Demo" version="5.0.0"/>',
    'sample-main/model/business/folder.xml': '<archimate:Folder xmlns:archimate="http://www.archimatetool.com/archimate" id="business-folder" name="Business" type="business"/>',
    'sample-main/model/business/BusinessActor_actor.xml': '<archimate:BusinessActor xmlns:archimate="http://www.archimatetool.com/archimate" id="actor" name="Repository Actor"/>',
    'sample-main/model/diagrams/folder.xml': '<archimate:Folder xmlns:archimate="http://www.archimatetool.com/archimate" id="diagrams-folder" name="Views" type="diagrams"/>',
    'sample-main/model/diagrams/ArchimateDiagramModel_view.xml': '<archimate:ArchimateDiagramModel xmlns:archimate="http://www.archimatetool.com/archimate" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" id="view" name="Repository View"><children xsi:type="archimate:DiagramModelArchimateObject" id="occurrence"><bounds x="10" y="20" width="120" height="55"/><archimateElement xsi:type="archimate:BusinessActor" href="../business/BusinessActor_actor.xml#actor"/></children></archimate:ArchimateDiagramModel>'
  }).map(([ path, contents ]) => [ path, new TextEncoder().encode(contents) ])));
  const tempRoot = await mkdtemp(resolve(tmpdir(), 'archi-viewer-coarchi-v1-'));
  const config = testConfig({
    cacheDir: tempRoot,
    gitlab: { baseUrl: 'https://gitlab.example', apiVersion: 'v4', token: 'archive-secret' },
    sources: [
      {
        id: 'coarchi-v1',
        name: 'CoArchi v1',
        source: { kind: 'gitlab', project: 'group/coarchi-v1', ref: 'main', format: 'coarchi-v1', modelPath: 'model' }
      }
    ]
  });
  let requestedUrl;
  const service = createModelService(config, {
    fetch: async (url, options) => {
      requestedUrl = url;
      assert.equal(options.headers['PRIVATE-TOKEN'], 'archive-secret');
      assert.match(url, /repository\/archive\.zip\?sha=main$/);

      return {
        ok: true,
        headers: { get: () => String(archive.byteLength) },
        arrayBuffer: async () => archive.buffer.slice(
          archive.byteOffset,
          archive.byteOffset + archive.byteLength
        )
      };
    }
  });

  try {
    const [ model ] = await service.listModels();
    const [ view ] = await service.listViews('coarchi-v1');
    const detail = await service.getViewDetail('coarchi-v1', view.identifier);

    assert.equal(model.name, 'CoArchi v1');
    assert.equal(model.counts.elements, 1);
    assert.equal(model.counts.views, 1);
    assert.equal(detail.view.elements[0].name, 'Repository Actor');
    assert.equal(detail.view.nodes[0].elementRef, 'actor');
    assert.ok(requestedUrl);
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});

test('external GitLab file URLs are validated, cached, and resolve v_ext_Git_ViewID', async () => {
  const nativeXml = await readFile(fixturePath, 'utf8');
  const linkedXml = nativeXml.replace(
    '<element xsi:type="archimate:BusinessActor" name="Archisurance" id="275"/>',
    `<element xsi:type="archimate:BusinessActor" name="Archisurance" id="275">
      <properties>
        <property key="v_ext_Git" value="https://gitlab.example/group/model/-/blob/main/model.archimate"/>
        <property key="v_ext_Git_ViewID" value="4224"/>
      </properties>
    </element>`
  );
  const tempRoot = await mkdtemp(resolve(tmpdir(), 'archi-viewer-backend-'));

  try {
    await writeFile(resolve(tempRoot, 'linked.archimate'), linkedXml);
    const config = testConfig({
      modelRoot: tempRoot,
      cacheDir: tempRoot,
      sources: [
        { id: 'linked', source: { kind: 'local', path: 'linked.archimate' } }
      ],
      gitlab: { baseUrl: 'https://gitlab.example', apiVersion: 'v4', token: 'external-token' }
    });
    let requestedUrl;
    const service = createModelService(config, {
      fetch: async (url, options) => {
        requestedUrl = url;
        assert.equal(options.headers['PRIVATE-TOKEN'], 'external-token');

        return { ok: true, text: async () => nativeXml };
      }
    });
    const detail = await service.getExternalView('linked', 'id-275');
    const cachedFiles = await readdir(resolve(tempRoot, 'external-models'));
    const externalViews = await service.listViews(detail.model.id);
    const subsequentDetail = await service.getViewDetail(detail.model.id, detail.view.identifier);

    assert.equal(detail.view.identifier, 'id-4224');
    assert.match(detail.exchangeXml, /<model/);
    assert.ok(detail.view.nodes.length > 0);
    assert.ok(externalViews.some(view => view.identifier === 'id-4224'));
    assert.equal(subsequentDetail.view.identifier, 'id-4224');
    assert.match(requestedUrl, /\/api\/v4\/projects\/group%2Fmodel\/repository\/files\/model\.archimate\/raw\?ref=main$/);
    assert.equal(cachedFiles.length, 1);
    assert.match(cachedFiles[0], /^model-[a-f0-9]{16}\.archimate$/);
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});

test('API serves health and view-list endpoints and rejects writes', async () => {
  const config = testConfig();
  const service = createModelService(config);
  const handler = createApiHandler(config, service);

  async function request(method, url) {
    const response = {
      headers: {},
      setHeader(name, value) {
        this.headers[name] = value;
      },
      end(body) {
        this.body = body;
      }
    };

    await handler({ method, url }, response);

    return response;
  }

  const health = await request('GET', '/api/health');
  assert.equal(health.statusCode, 200);
  assert.deepEqual(JSON.parse(health.body), { status: 'ok' });

  const views = await request('GET', '/api/models/fixture/views');
  assert.equal(views.statusCode, 200);
  assert.ok(JSON.parse(views.body).views.length > 0);

  const write = await request('POST', '/api/models');
  assert.equal(write.statusCode, 405);
});
