import { ArchitectureViewer } from '../index.js';
import { installViewReferenceNavigation } from './view-reference-navigation.js';
import '../assets/archimate-js.css';
import './styles.css';

const viewer = new ArchitectureViewer({
  container: document.querySelector('#viewer')
});

const modelName = document.querySelector('#model-name');
const modelStatus = document.querySelector('#model-status');
const viewName = document.querySelector('#view-name');
const modelSummary = document.querySelector('#model-summary');
const errorBanner = document.querySelector('#error-banner');
const backButton = document.querySelector('#back-button');
const propertiesTitle = document.querySelector('#properties-title');
const propertiesEmpty = document.querySelector('#properties-empty');
const propertiesContent = document.querySelector('#properties-content');
const propertiesType = document.querySelector('#properties-type');
const propertiesRows = document.querySelector('#properties-rows');
let activeModel;
let activeXml;
let currentViewDetail;
let selectedShape;
let navigationHistory = [];
let externalOverlayIds = [];
let detailRequest = 0;

installViewReferenceNavigation(viewer, error => {
  errorBanner.hidden = false;
  errorBanner.textContent = `Could not open the referenced view: ${error.message}`;
});

document.querySelector('.canvas-toolrail').addEventListener('click', event => {
  const action = event.target.closest('[data-canvas-action]')?.getAttribute('data-canvas-action');

  if (action === 'fit') {
    viewer.get('canvas').zoom('fit-viewport');
  } else if (action === 'zoom-in' || action === 'zoom-out') {
    const canvas = viewer.get('canvas');
    const currentZoom = canvas.zoom();
    const factor = action === 'zoom-in' ? 1.2 : 1 / 1.2;

    canvas.zoom(Math.max(0.2, Math.min(2.5, currentZoom * factor)));
  }
});

viewer.on('view.opened', event => {
  if (event.view) {
    selectedShape = null;
    currentViewDetail = null;
    renderSelectedProperties();
    viewName.textContent = event.view.name || event.view.identifier;

    viewer.get('elementRegistry').getAll().forEach(element => {
      const graphics = viewer.get('elementRegistry').getGraphics(element);
      const isViewReference = Boolean(element.businessObject && element.businessObject.viewRef);
      const isShape = element.width !== undefined && element.height !== undefined;

      if (graphics) {
        graphics.classList.toggle('archimate-view-reference', isViewReference);
        graphics.classList.toggle('archimate-inspectable', isShape);
      }
    });

    refreshExternalLinks(event.view).catch(showError);
  }
});

viewer.on('selection.changed', event => {
  selectedShape = event.newSelection.at(-1) || null;
  renderSelectedProperties();
});

backButton.addEventListener('click', () => {
  goBack().catch(showError);
});

async function getJson(url) {
  const response = await fetch(url);
  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.error?.message || `Request failed (${response.status})`);
  }

  return result;
}

function showError(error) {
  errorBanner.hidden = false;
  errorBanner.classList.remove('error-banner--warning');
  errorBanner.textContent = error.message;
}

async function refreshExternalLinks(view) {
  const requestId = ++detailRequest;
  const overlays = viewer.get('overlays');

  externalOverlayIds.forEach(id => overlays.remove(id));
  externalOverlayIds = [];

  if (!activeModel) return;

  const { view: detail } = await getJson(
    `/api/models/${encodeURIComponent(activeModel.id)}/views/${encodeURIComponent(view.identifier)}`
  );

  if (requestId !== detailRequest) return;
  currentViewDetail = detail;
  renderSelectedProperties();

  const linkedElementIds = new Set(
    detail.elements
      .filter(element => element.ext?.values?.v_ext_Git && element.ext?.values?.v_ext_Git_ViewID)
      .map(element => element.identifier)
  );

  if (!linkedElementIds.size) return;

  viewer.get('elementRegistry').getAll().forEach(shape => {
    const reference = shape.businessObject?.elementRef;
    const semanticId = reference?.identifier || reference?.id;

    if (!linkedElementIds.has(semanticId)) return;

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'archimate-external-link';
    button.textContent = '↗';
    button.title = 'Open linked GitLab model view';
    button.setAttribute('aria-label', `Open linked model from ${reference.name || 'element'}`);
    button.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      openExternalView(semanticId).catch(showError);
    });

    externalOverlayIds.push(overlays.add(shape, 'external-model-link', {
      position: { top: -12, right: -12 },
      html: button
    }));
  });
}

function renderSelectedProperties() {
  if (!selectedShape || !currentViewDetail) {
    propertiesTitle.textContent = 'Properties';
    propertiesType.textContent = '';
    propertiesEmpty.textContent = 'Select an element in the diagram to inspect its properties.';
    propertiesRows.replaceChildren();
    propertiesEmpty.hidden = false;
    propertiesContent.hidden = true;

    return;
  }

  const businessObject = selectedShape.businessObject || {};
  const semanticReference = businessObject.elementRef;
  const relationReference = businessObject.relationshipRef;
  const semanticId = semanticReference?.identifier || semanticReference?.id;
  const relationId = relationReference?.identifier || relationReference?.id;
  const semantic = currentViewDetail.elements.find(item => item.identifier === semanticId);
  const relationship = currentViewDetail.relationships.find(item => item.identifier === relationId);
  const occurrence = findViewOccurrence(currentViewDetail.nodes, businessObject.identifier || businessObject.id);
  const record = semantic || relationship || occurrence?.element || occurrence;

  if (!record) {
    propertiesTitle.textContent = 'Properties';
    propertiesEmpty.textContent = 'No model properties are available for this diagram item.';
    propertiesEmpty.hidden = false;
    propertiesContent.hidden = true;

    return;
  }

  const displayName = record.name || occurrence?.label || businessObject.name || 'Unnamed element';
  const rows = [];
  const seenKeys = new Set();
  const addRow = (name, value) => {
    if (value === undefined || value === null || value === '') return;
    const normalized = String(name);
    rows.push({ name: normalized, value: String(value) });
    seenKeys.add(normalized);
  };

  addRow('Name', displayName);
  addRow('Type', record.type || businessObject.type);
  addRow('Documentation', record.documentation || occurrence?.documentation);
  (record.properties || []).forEach(property => addRow(property.key, property.value));

  Object.entries(record.ext?.values || {}).forEach(([ name, value ]) => {
    if (!seenKeys.has(name)) addRow(name, value);
  });
  (record.ext?.attributes || []).forEach(attribute => {
    addRow(`${attribute.namespace}:${attribute.name}`, attribute.value);
  });

  propertiesTitle.textContent = displayName;
  propertiesType.textContent = record.type || businessObject.type || '';
  propertiesRows.replaceChildren(...rows.map(({ name, value }) => {
    const row = document.createElement('tr');
    const nameCell = document.createElement('td');
    const valueCell = document.createElement('td');

    nameCell.textContent = name;
    valueCell.textContent = value;
    row.append(nameCell, valueCell);

    return row;
  }));
  propertiesEmpty.hidden = true;
  propertiesContent.hidden = false;
}

function findViewOccurrence(nodes, identifier) {
  for (const node of nodes) {
    if (node.identifier === identifier) return node;
    const childMatch = findViewOccurrence(node.children || [], identifier);

    if (childMatch) return childMatch;
  }

  return null;
}

async function openExternalView(elementId) {
  const currentView = viewer.getCurrentView();
  const result = await getJson(
    `/api/models/${encodeURIComponent(activeModel.id)}/elements/${encodeURIComponent(elementId)}/external-view`
  );

  navigationHistory.push({
    model: activeModel,
    xml: activeXml,
    viewId: currentView?.identifier
  });
  activeModel = result.model;
  activeXml = result.exchangeXml;
  await renderModelView(result.view.identifier);
}

async function goBack() {
  const previous = navigationHistory.pop();

  if (!previous) return;

  activeModel = previous.model;
  activeXml = previous.xml;
  await renderModelView(previous.viewId);
}

async function renderModelView(viewId) {
  externalOverlayIds = [];
  modelName.textContent = activeModel.name;
  modelStatus.textContent = `${activeModel.counts.views} views · ${activeModel.source}`;
  modelSummary.textContent =
    `${activeModel.counts.elements} elements · ${activeModel.counts.relationships} relationships · ${activeModel.counts.views} views`;
  backButton.hidden = navigationHistory.length === 0;
  errorBanner.hidden = true;

  await viewer.importXML(activeXml);

  if (viewId) await viewer.openView(viewId);

  viewer.get('canvas').zoom('fit-viewport');
}

try {
  const { models } = await getJson('/api/models');
  activeModel = models[0];

  if (!activeModel) throw new Error('No models are configured.');

  const { views } = await getJson(`/api/models/${encodeURIComponent(activeModel.id)}/views`);
  const response = await fetch(`/api/models/${encodeURIComponent(activeModel.id)}/exchange.xml`);

  if (!response.ok) {
    const result = await response.json();
    throw new Error(result.error?.message || `Request failed (${response.status})`);
  }

  activeXml = await response.text();
  modelName.textContent = activeModel.name;
  modelStatus.textContent = `${activeModel.counts.views} views · ${activeModel.source}`;
  modelSummary.textContent =
    `${activeModel.counts.elements} elements · ${activeModel.counts.relationships} relationships · ${activeModel.counts.views} views`;

  const importResult = await viewer.importXML(activeXml);
  const initialView = views.slice().sort((left, right) => left.name.localeCompare(right.name))[0];

  if (initialView) await viewer.openView(initialView.identifier);

  viewer.get('canvas').zoom('fit-viewport');

  if (activeModel.warnings.length) {
    modelStatus.textContent = `${activeModel.counts.views} views · ${activeModel.warnings.length} conversion notes`;
    errorBanner.hidden = false;
    errorBanner.textContent =
      `Some native details may not be represented in this preview: ${activeModel.warnings.join('; ')}`;
    errorBanner.classList.add('error-banner--warning');
  }

  if (importResult.warnings.length) {
    modelStatus.textContent = `${activeModel.counts.views} views · ${importResult.warnings.length} renderer notes`;
  }
} catch (error) {
  modelStatus.textContent = 'Unable to open model';
  errorBanner.hidden = false;
  errorBanner.textContent = `Could not load the Archi model: ${error.message}`;
  console.error(error);
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => viewer.destroy());
}
