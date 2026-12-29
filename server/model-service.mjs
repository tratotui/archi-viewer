import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';
import { DOMImplementation, DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { unzipSync } from 'fflate';

import { convertArchiNative } from '../app/native-to-exchange.js';

const XML_RUNTIME = { DOMImplementation, DOMParser, XMLSerializer };
const XSI_NS = 'http://www.w3.org/2001/XMLSchema-instance';
const ARCHIMODEL_NS = 'https://archimodel.net/xsd/1.0/';
const ARCHI_NS = 'http://www.archimatetool.com/archimate';
const MAX_GITLAB_ARCHIVE_BYTES = 100 * 1024 * 1024;

export class ModelServiceError extends Error {
  constructor(message, statusCode = 500, code = 'MODEL_SERVICE_ERROR') {
    super(message);
    this.name = 'ModelServiceError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function createModelService(config, dependencies = {}) {
  const fetchImpl = dependencies.fetch || globalThis.fetch;
  const modelsById = new Map(config.sources.map(source => [ source.id, source ]));
  const externalSources = new Map();
  const cache = new Map();
  const loading = new Map();

  async function loadModel(source) {
    const cached = cache.get(source.id);

    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }

    if (loading.has(source.id)) {
      return loading.get(source.id);
    }

    const pending = (async () => {
      const nativeXml = await loadNativeXml(source);
      let converted;

      try {
        converted = convertArchiNative(nativeXml, XML_RUNTIME);
      } catch (error) {
        throw new ModelServiceError(`Could not parse model "${source.id}": ${error.message}`, 422, 'INVALID_MODEL');
      }

      const value = {
        id: source.id,
        name: source.name || converted.name,
        source: source.kind || source.source?.kind || 'local',
        counts: converted.counts,
        model: converted.model,
        exchangeXml: converted.xml,
        warnings: converted.warnings
      };

      cache.set(source.id, {
        value,
        expiresAt: Date.now() + config.cacheTtlSeconds * 1000
      });

      return value;
    })();

    loading.set(source.id, pending);

    try {
      return await pending;
    } finally {
      loading.delete(source.id);
    }
  }

  async function loadNativeXml(source) {
    const descriptor = source.source || source;
    const kind = descriptor.kind || source.kind || 'local';

    if (kind === 'local') {
      const filePath = resolve(config.modelRoot, descriptor.path || '');

      if (!isWithin(config.modelRoot, filePath)) {
        throw new ModelServiceError(`Model "${source.id}" resolves outside the configured model root.`, 400, 'INVALID_MODEL_PATH');
      }

      try {
        return await readFile(filePath, 'utf8');
      } catch (error) {
        if (error.code === 'ENOENT') {
          throw new ModelServiceError(`Model file for "${source.id}" was not found.`, 404, 'MODEL_NOT_FOUND');
        }

        throw error;
      }
    }

    if (kind === 'gitlab') {
      return loadGitLabSource(source.id, descriptor, source.cacheBucket || 'gitlab');
    }

    throw new ModelServiceError(`Unsupported model source "${kind}".`, 400, 'UNSUPPORTED_SOURCE');
  }

  async function loadGitLabFile(modelId, source, cacheBucket = 'gitlab') {
    if (!config.gitlab.token) {
      throw new ModelServiceError('GitLab access is not configured on the server.', 503, 'GITLAB_NOT_CONFIGURED');
    }

    if (!source.project || !source.ref || !source.filePath) {
      throw new ModelServiceError(
        `GitLab source "${modelId}" needs project, ref, and filePath.`,
        400,
        'INVALID_GITLAB_SOURCE'
      );
    }

    const cacheKey = createHash('sha256')
      .update(JSON.stringify([ source.project, source.ref, source.filePath ]))
      .digest('hex');
    const projectName = source.project.split('/').filter(Boolean).at(-1) || 'external-model';
    const safeProjectName = projectName.replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 80);
    const cacheName = cacheBucket === 'external-models'
      ? `${safeProjectName}-${cacheKey.slice(0, 16)}.archimate`
      : `${cacheKey}.archimate`;
    const cachePath = resolve(config.cacheDir, cacheBucket, cacheName);

    try {
      const cacheInfo = await stat(cachePath);

      if (Date.now() - cacheInfo.mtimeMs < config.cacheTtlSeconds * 1000) {
        return await readFile(cachePath, 'utf8');
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }

    const apiVersion = config.gitlab.apiVersion;
    const project = encodeURIComponent(source.project);
    const filePath = encodeURIComponent(source.filePath);
    const ref = encodeURIComponent(source.ref);
    const url = `${config.gitlab.baseUrl}/api/${apiVersion}/projects/${project}/repository/files/${filePath}/raw?ref=${ref}`;

    let response;

    try {
      response = await fetchImpl(url, {
        headers: { 'PRIVATE-TOKEN': config.gitlab.token },
        redirect: 'error'
      });
    } catch {
      throw new ModelServiceError('GitLab could not be reached.', 502, 'GITLAB_UNAVAILABLE');
    }

    if (!response.ok) {
      const status = response.status === 404 ? 404 : response.status === 401 || response.status === 403 ? 502 : 502;
      const code = response.status === 404 ? 'GITLAB_FILE_NOT_FOUND' : 'GITLAB_REQUEST_FAILED';

      throw new ModelServiceError(`GitLab model fetch failed (${response.status}).`, status, code);
    }

    const contents = await response.text();
    await mkdir(resolve(config.cacheDir, cacheBucket), { recursive: true });
    const temporaryPath = `${cachePath}.${globalThis.process.pid}.${randomUUID()}.tmp`;
    await writeFile(temporaryPath, contents, { encoding: 'utf8', mode: 0o600 });
    await rename(temporaryPath, cachePath);

    return contents;
  }

  async function loadGitLabSource(modelId, source, cacheBucket = 'gitlab') {
    const format = source.format || 'native';

    if (format === 'coarchi-v1') {
      return loadCoArchiV1Archive(modelId, source, cacheBucket);
    }

    if (format !== 'native' && format !== 'coarchi-v2') {
      throw new ModelServiceError(`Unsupported GitLab model format "${format}".`, 400, 'UNSUPPORTED_MODEL_FORMAT');
    }

    const filePath = source.filePath || (format === 'coarchi-v2' ? 'model.archimate' : '');

    return loadGitLabFile(modelId, { ...source, filePath }, cacheBucket);
  }

  async function loadCoArchiV1Archive(modelId, source, cacheBucket) {
    if (!config.gitlab.token) {
      throw new ModelServiceError('GitLab access is not configured on the server.', 503, 'GITLAB_NOT_CONFIGURED');
    }

    const modelPath = normalizeRepositoryPath(source.modelPath || 'model');

    if (!source.project || !source.ref || !modelPath) {
      throw new ModelServiceError(
        `GitLab coArchi v1 source "${modelId}" needs project, ref, and modelPath.`,
        400,
        'INVALID_GITLAB_SOURCE'
      );
    }

    const cacheKey = createHash('sha256')
      .update(JSON.stringify([ source.project, source.ref, 'coarchi-v1', modelPath ]))
      .digest('hex');
    const projectName = source.project.split('/').filter(Boolean).at(-1) || 'external-model';
    const safeProjectName = projectName.replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 80);
    const cacheName = cacheBucket === 'external-models'
      ? `${safeProjectName}-${cacheKey.slice(0, 16)}.archimate`
      : `${cacheKey}.archimate`;
    const cachePath = resolve(config.cacheDir, cacheBucket, cacheName);

    try {
      const cacheInfo = await stat(cachePath);

      if (Date.now() - cacheInfo.mtimeMs < config.cacheTtlSeconds * 1000) {
        return await readFile(cachePath, 'utf8');
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }

    const project = encodeURIComponent(source.project);
    const ref = encodeURIComponent(source.ref);
    const url = `${config.gitlab.baseUrl}/api/${config.gitlab.apiVersion}/projects/${project}/repository/archive.zip?sha=${ref}`;
    let response;

    try {
      response = await fetchImpl(url, {
        headers: { 'PRIVATE-TOKEN': config.gitlab.token },
        redirect: 'error'
      });
    } catch {
      throw new ModelServiceError('GitLab could not be reached.', 502, 'GITLAB_UNAVAILABLE');
    }

    if (!response.ok) {
      const status = response.status === 404 ? 404 : 502;
      const code = response.status === 404 ? 'GITLAB_FILE_NOT_FOUND' : 'GITLAB_REQUEST_FAILED';

      throw new ModelServiceError(`GitLab model archive fetch failed (${response.status}).`, status, code);
    }

    const contentLength = Number(response.headers?.get?.('content-length') || 0);

    if (contentLength > MAX_GITLAB_ARCHIVE_BYTES) {
      throw new ModelServiceError('GitLab model archive exceeds the 100 MB limit.', 413, 'MODEL_ARCHIVE_TOO_LARGE');
    }

    let nativeXml;

    try {
      const archive = new Uint8Array(await response.arrayBuffer());

      if (archive.byteLength > MAX_GITLAB_ARCHIVE_BYTES) {
        throw new ModelServiceError('GitLab model archive exceeds the 100 MB limit.', 413, 'MODEL_ARCHIVE_TOO_LARGE');
      }

      nativeXml = graficoArchiveToNative(archive, modelPath);
    } catch (error) {
      if (error instanceof ModelServiceError) throw error;

      throw new ModelServiceError(
        `Could not read coArchi v1 repository model: ${error.message}`,
        422,
        'INVALID_COARCHI_V1_MODEL'
      );
    }

    await mkdir(resolve(config.cacheDir, cacheBucket), { recursive: true });
    const temporaryPath = `${cachePath}.${globalThis.process.pid}.${randomUUID()}.tmp`;
    await writeFile(temporaryPath, nativeXml, { encoding: 'utf8', mode: 0o600 });
    await rename(temporaryPath, cachePath);

    return nativeXml;
  }

  function getSource(sourceId) {
    let source = modelsById.get(sourceId);

    if (!source) {
      source = externalSources.get(sourceId);

      if (source && source.expiresAt <= Date.now()) {
        externalSources.delete(sourceId);
        source = null;
      }
    }

    if (!source) {
      throw new ModelServiceError(`Model "${sourceId}" was not found.`, 404, 'MODEL_NOT_FOUND');
    }

    return source;
  }

  return {
    async listModels() {
      return Promise.all(config.sources.map(async source => {
        const model = await loadModel(source);

        return {
          id: model.id,
          name: model.name,
          source: model.source,
          counts: model.counts,
          defaultViewId: model.model.views[0]?.identifier || null,
          warnings: model.warnings
        };
      }));
    },

    async getModel(sourceId) {
      const model = await loadModel(getSource(sourceId));

      return {
        id: model.id,
        name: model.name,
        source: model.source,
        counts: model.counts,
        defaultViewId: model.model.views[0]?.identifier || null,
        warnings: model.warnings
      };
    },

    async listViews(sourceId) {
      const model = await loadModel(getSource(sourceId));

      return model.model.views;
    },

    async getViewDetail(sourceId, viewId) {
      const model = await loadModel(getSource(sourceId));
      const nativeView = model.model.views.find(view => view.identifier === viewId);

      if (!nativeView) {
        throw new ModelServiceError(`View "${viewId}" was not found in model "${sourceId}".`, 404, 'VIEW_NOT_FOUND');
      }

      const exchange = new DOMParser().parseFromString(model.exchangeXml, 'application/xml');
      const view = descendants(exchange.documentElement, 'view')
        .find(candidate => candidate.getAttribute('identifier') === viewId);

      if (!view) {
        throw new ModelServiceError(`View "${viewId}" was not found in the rendered model.`, 404, 'VIEW_NOT_FOUND');
      }

      const elementsById = new Map(model.model.elements.map(element => [ element.identifier, element ]));
      const relationshipsById = new Map(model.model.relationships.map(relationship => [
        relationship.identifier,
        relationship
      ]));
      const nodes = direct(view, 'node').map(node => mapNode(node, elementsById));
      const connections = direct(view, 'connection').map(connection => mapConnection(connection, relationshipsById));
      const usedElementIds = new Set();
      const usedRelationshipIds = new Set();

      visitNodes(nodes, node => {
        if (node.elementRef) usedElementIds.add(node.elementRef);
      });
      connections.forEach(connection => {
        if (connection.relationshipRef) usedRelationshipIds.add(connection.relationshipRef);
      });

      return {
        model: {
          id: model.id,
          name: model.name,
          source: model.source,
          counts: model.counts
        },
        view: {
          ...nativeView,
          nodes,
          connections,
          elements: Array.from(usedElementIds, id => elementsById.get(id)).filter(Boolean),
          relationships: Array.from(usedRelationshipIds, id => relationshipsById.get(id)).filter(Boolean)
        }
      };
    },

    async getExchangeXml(sourceId) {
      return (await loadModel(getSource(sourceId))).exchangeXml;
    },

    async fetchExternalModel(source) {
      const id = `external-${createHash('sha256').update(JSON.stringify(source)).digest('hex').slice(0, 16)}`;

      return loadGitLabFile(id, source, 'external-models');
    },

    async getExternalView(sourceId, elementId) {
      const model = await loadModel(getSource(sourceId));
      const element = model.model.elements.find(item => item.identifier === elementId);

      if (!element) {
        throw new ModelServiceError(`Element "${elementId}" was not found.`, 404, 'ELEMENT_NOT_FOUND');
      }

      const externalGit = element.ext.values.v_ext_Git;
      const externalViewId = element.ext.values.v_ext_Git_ViewID;

      if (!externalGit || !externalViewId) {
        throw new ModelServiceError(
          `Element "${elementId}" does not contain v_ext_Git and v_ext_Git_ViewID properties.`,
          422,
          'EXTERNAL_VIEW_NOT_CONFIGURED'
        );
      }

      const externalSource = parseExternalGitSource(externalGit, config.gitlab);
      const externalModelId = `external-${createHash('sha256').update(externalGit).digest('hex').slice(0, 16)}`;
      const nativeXml = await loadGitLabSource(`${sourceId}:${elementId}`, externalSource, 'external-models');
      let converted;

      try {
        converted = convertArchiNative(nativeXml, XML_RUNTIME);
      } catch (error) {
        throw new ModelServiceError(`Could not parse external model: ${error.message}`, 422, 'INVALID_EXTERNAL_MODEL');
      }

      const externalView = converted.model.views.find(view =>
        view.identifier === externalViewId || view.identifier === safeId(externalViewId)
      );

      if (!externalView) {
        throw new ModelServiceError(`External view "${externalViewId}" was not found.`, 404, 'VIEW_NOT_FOUND');
      }

      const externalModel = {
        id: externalModelId,
        name: converted.name,
        source: 'gitlab',
        counts: converted.counts,
        model: converted.model,
        exchangeXml: converted.xml,
        warnings: converted.warnings
      };
      const externalSourceRecord = {
        id: externalModelId,
        name: converted.name,
        source: { kind: 'gitlab', ...externalSource },
        cacheBucket: 'external-models',
        expiresAt: Date.now() + config.cacheTtlSeconds * 1000
      };
      externalSources.set(externalModelId, externalSourceRecord);
      cache.set(externalModelId, {
        value: externalModel,
        expiresAt: Date.now() + config.cacheTtlSeconds * 1000
      });

      return {
        model: {
          id: externalModelId,
          name: converted.name,
          source: 'gitlab',
          counts: converted.counts
        },
        view: await createViewDetail(externalModel, externalView),
        exchangeXml: converted.xml
      };
    },

    cacheInfo() {
      return {
        directory: config.cacheDir,
        ttlSeconds: config.cacheTtlSeconds
      };
    }
  };
}

function mapNode(node, elementsById) {
  const elementRef = node.getAttribute('elementRef') || null;
  const nodeRecord = {
    identifier: node.getAttribute('identifier'),
    type: node.getAttributeNS(XSI_NS, 'type') || node.getAttribute('xsi:type'),
    x: numericAttribute(node, 'x'),
    y: numericAttribute(node, 'y'),
    width: numericAttribute(node, 'w'),
    height: numericAttribute(node, 'h'),
    elementRef,
    element: elementRef ? elementsById.get(elementRef) || null : null,
    label: textOf(node, 'label'),
    documentation: textOf(node, 'documentation'),
    viewRef: node.getAttributeNS(ARCHIMODEL_NS, 'viewRef') || null
  };

  nodeRecord.children = direct(node, 'node').map(child => mapNode(child, elementsById));

  return nodeRecord;
}

async function createViewDetail(model, viewRecord) {
  const exchange = new DOMParser().parseFromString(model.exchangeXml, 'application/xml');
  const view = descendants(exchange.documentElement, 'view')
    .find(candidate => candidate.getAttribute('identifier') === viewRecord.identifier);

  if (!view) {
    throw new ModelServiceError(`View "${viewRecord.identifier}" was not found in the rendered model.`, 404, 'VIEW_NOT_FOUND');
  }

  const elementsById = new Map(model.model.elements.map(element => [ element.identifier, element ]));
  const relationshipsById = new Map(model.model.relationships.map(relationship => [
    relationship.identifier,
    relationship
  ]));
  const nodes = direct(view, 'node').map(node => mapNode(node, elementsById));
  const connections = direct(view, 'connection').map(connection => mapConnection(connection, relationshipsById));
  const usedElementIds = new Set();
  const usedRelationshipIds = new Set();

  visitNodes(nodes, node => {
    if (node.elementRef) usedElementIds.add(node.elementRef);
  });
  connections.forEach(connection => {
    if (connection.relationshipRef) usedRelationshipIds.add(connection.relationshipRef);
  });

  return {
    ...viewRecord,
    nodes,
    connections,
    elements: Array.from(usedElementIds, id => elementsById.get(id)).filter(Boolean),
    relationships: Array.from(usedRelationshipIds, id => relationshipsById.get(id)).filter(Boolean)
  };
}

function mapConnection(connection, relationshipsById) {
  const relationshipRef = connection.getAttribute('relationshipRef') || null;

  return {
    identifier: connection.getAttribute('identifier'),
    source: connection.getAttribute('source'),
    target: connection.getAttribute('target'),
    relationshipRef,
    relationship: relationshipRef ? relationshipsById.get(relationshipRef) || null : null,
    bendpoints: direct(connection, 'bendpoint').map(point => ({
      x: numericAttribute(point, 'x'),
      y: numericAttribute(point, 'y')
    }))
  };
}

function visitNodes(nodes, visitor) {
  nodes.forEach(node => {
    visitor(node);
    visitNodes(node.children, visitor);
  });
}

function numericAttribute(element, name) {
  const value = element.getAttribute(name);

  return value === '' ? null : Number(value);
}

function textOf(element, name) {
  return direct(element, name)[0]?.textContent?.trim() || '';
}

function direct(element, name) {
  return Array.from(element.childNodes || [])
    .filter(child => child.nodeType === 1 && (child.localName || child.nodeName.split(':').pop()) === name);
}

function descendants(element, name) {
  return Array.from(element.getElementsByTagName('*'))
    .filter(child => (child.localName || child.nodeName.split(':').pop()) === name);
}

function isWithin(parent, candidate) {
  const rel = relative(parent, candidate);

  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

function parseExternalGitSource(value, gitlabConfig) {
  let locator;

  try {
    locator = new URL(value);
  } catch {
    throw new ModelServiceError('v_ext_Git must be a GitLab file URL.', 422, 'INVALID_EXTERNAL_GIT_REFERENCE');
  }

  const configuredHost = new URL(gitlabConfig.baseUrl);

  if (locator.protocol !== 'https:' && locator.protocol !== 'http:') {
    throw new ModelServiceError('v_ext_Git must use HTTP or HTTPS.', 422, 'INVALID_EXTERNAL_GIT_REFERENCE');
  }

  if (locator.origin !== configuredHost.origin) {
    throw new ModelServiceError(
      'v_ext_Git must use the configured GitLab host.',
      422,
      'EXTERNAL_GIT_HOST_MISMATCH'
    );
  }

  const match = locator.pathname.match(/^(?<project>\/.+?)\/-\/(?<mode>blob|raw)\/(?<ref>[^/]+)\/(?<filePath>.+)$/);

  if (!match) {
    throw new ModelServiceError(
      'v_ext_Git must point to a GitLab model file using /-/blob/<ref>/<filePath> or /-/raw/<ref>/<filePath>.',
      422,
      'INVALID_EXTERNAL_GIT_REFERENCE'
    );
  }

  let project;
  let ref;
  let filePath;

  try {
    project = decodeURIComponent(match.groups.project.slice(1));
    ref = decodeURIComponent(match.groups.ref);
    filePath = decodeURIComponent(match.groups.filePath);
  } catch {
    throw new ModelServiceError('v_ext_Git contains invalid URL encoding.', 422, 'INVALID_EXTERNAL_GIT_REFERENCE');
  }

  return {
    project,
    ref,
    filePath,
    ...(filePath.endsWith('/folder.xml')
      ? { format: 'coarchi-v1', modelPath: filePath.slice(0, -'/folder.xml'.length) }
      : { format: 'coarchi-v2' })
  };
}

function graficoArchiveToNative(archive, modelPath) {
  const files = unzipSync(archive),
      suffix = `${normalizeRepositoryPath(modelPath)}/folder.xml`,
      modelDescriptorPath = Object.keys(files).find(path => path === suffix || path.endsWith(`/${suffix}`));

  if (!modelDescriptorPath) {
    throw new Error(`could not find "${suffix}" in the repository archive`);
  }

  const modelRootPath = modelDescriptorPath.slice(0, -'folder.xml'.length),
      rootDescriptor = parseXml(files[modelDescriptorPath], modelDescriptorPath).documentElement;

  if (localName(rootDescriptor) !== 'ArchimateModel') {
    throw new Error('the model root folder.xml is not an ArchimateModel');
  }

  const document = new DOMImplementation().createDocument(ARCHI_NS, 'archimate:model'),
      nativeModel = document.documentElement;

  nativeModel.setAttributeNS('http://www.w3.org/2000/xmlns/', 'xmlns:archimate', ARCHI_NS);
  nativeModel.setAttributeNS('http://www.w3.org/2000/xmlns/', 'xmlns:xsi', XSI_NS);
  copyAttributes(rootDescriptor, nativeModel);

  const foldersByPath = new Map([ [ '', nativeModel ] ]);
  const modelFiles = Object.keys(files)
    .filter(path => path.startsWith(modelRootPath) && path.endsWith('.xml'))
    .sort((a, b) => a.localeCompare(b));
  const folderDescriptors = modelFiles
    .filter(path => path.endsWith('/folder.xml') && path !== modelDescriptorPath)
    .sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));

  folderDescriptors.forEach(path => {
    const relativeFolder = path.slice(modelRootPath.length, -'folder.xml'.length).replace(/\/$/, ''),
        parentPath = parentRepositoryPath(relativeFolder),
        descriptor = parseXml(files[path], path).documentElement,
        folder = document.createElement('folder');

    if (localName(descriptor) !== 'Folder') {
      throw new Error(`"${path}" does not describe a GRAFICO Folder`);
    }

    copyAttributes(descriptor, folder);
    const parent = foldersByPath.get(parentPath);

    if (!parent) {
      throw new Error(`GRAFICO folder "${relativeFolder}" has no parent folder`);
    }

    parent.appendChild(folder);
    foldersByPath.set(relativeFolder, folder);
  });

  modelFiles.forEach(path => {
    if (path.endsWith('/folder.xml') || path === modelDescriptorPath) return;

    const relativeFile = path.slice(modelRootPath.length),
        parentPath = parentRepositoryPath(relativeFile),
        parent = foldersByPath.get(parentPath);

    if (!parent) return;

    const sourceElement = parseXml(files[path], path).documentElement,
        nativeElement = document.createElement('element');

    nativeElement.setAttributeNS(XSI_NS, 'xsi:type', `archimate:${localName(sourceElement)}`);
    copyAttributes(sourceElement, nativeElement);

    direct(sourceElement, 'source').forEach(source => {
      const id = referenceId(source.getAttribute('href'));
      if (id) nativeElement.setAttribute('source', id);
    });
    direct(sourceElement, 'target').forEach(target => {
      const id = referenceId(target.getAttribute('href'));
      if (id) nativeElement.setAttribute('target', id);
    });
    Array.from(sourceElement.childNodes || []).forEach(child => {
      nativeElement.appendChild(copyNode(document, child));
    });
    parent.appendChild(nativeElement);
  });

  return new XMLSerializer().serializeToString(document);
}

function parseXml(source, path) {
  const document = new DOMParser().parseFromString(
    typeof source === 'string' ? source : new TextDecoder().decode(source),
    'application/xml'
  );

  if (!document.documentElement || localName(document.documentElement) === 'parsererror') {
    throw new Error(`"${path}" is not valid XML`);
  }

  return document;
}

function copyAttributes(source, target) {
  Array.from(source.attributes || []).forEach(attribute => {
    if (attribute.namespaceURI === 'http://www.w3.org/2000/xmlns/' || attribute.name === 'xmlns') return;

    let value = attribute.value;

    if (attribute.namespaceURI === XSI_NS && attribute.localName === 'type') {
      value = value
        .replace(/:DiagramModelArchimateObject$/, ':DiagramObject')
        .replace(/:DiagramModelGroup$/, ':Group')
        .replace(/:DiagramModelConnection$/, ':Connection')
        .replace(/:DiagramModelNote$/, ':Note');
    }

    if (attribute.namespaceURI) {
      target.setAttributeNS(attribute.namespaceURI, attribute.name, value);
    } else {
      target.setAttribute(attribute.name, value);
    }
  });
}

function copyNode(document, source) {
  if (source.nodeType === 3) return document.createTextNode(source.nodeValue);
  if (source.nodeType === 4) return document.createCDATASection(source.nodeValue);
  if (source.nodeType !== 1) return document.createTextNode('');

  const sourceName = localName(source),
      name = sourceName === 'children' ? 'child' : source.nodeName,
      clone = source.namespaceURI
        ? document.createElementNS(source.namespaceURI, name)
        : document.createElement(name);

  copyAttributes(source, clone);
  Array.from(source.childNodes || []).forEach(child => clone.appendChild(copyNode(document, child)));

  return clone;
}

function localName(element) {
  return element.localName || element.nodeName.split(':').pop();
}

function referenceId(href) {
  const hashIndex = (href || '').lastIndexOf('#');

  return hashIndex === -1 ? '' : href.slice(hashIndex + 1);
}

function normalizeRepositoryPath(value) {
  const normalized = String(value || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');

  if (!normalized || normalized.split('/').some(segment => !segment || segment === '.' || segment === '..')) {
    throw new ModelServiceError('GitLab modelPath must be a safe repository-relative path.', 400, 'INVALID_GITLAB_SOURCE');
  }

  return normalized;
}

function parentRepositoryPath(path) {
  const segments = path.replace(/\/$/, '').split('/').filter(Boolean);

  segments.pop();

  return segments.join('/');
}

function safeId(value) {
  const cleaned = String(value || '').replace(/[^A-Za-z0-9_.-]/g, '_');

  return /^[A-Za-z_]/.test(cleaned) ? cleaned : `id-${cleaned}`;
}
