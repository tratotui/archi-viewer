const ARCHI_NS = 'http://www.archimatetool.com/archimate';
const EXCHANGE_NS = 'http://www.opengroup.org/xsd/archimate/3.0/';
const XSI_NS = 'http://www.w3.org/2001/XMLSchema-instance';
const ARCHIMODEL_NS = 'https://archimodel.net/xsd/1.0/';

const localName = element => element.localName || element.nodeName.split(':').pop();
const typeName = element => (element.getAttributeNS(XSI_NS, 'type') || '').split(':').pop();
const direct = (element, name) => Array.from(element.childNodes || [])
  .filter(child => child.nodeType === 1 && localName(child) === name);
const first = (element, name) => direct(element, name)[0];
const textOf = (element, name) => first(element, name)?.textContent?.trim() || '';
const safeId = value => {
  const cleaned = String(value || '').replace(/[^A-Za-z0-9_.-]/g, '_');

  return /^[A-Za-z_]/.test(cleaned) ? cleaned : `id-${cleaned}`;
};

export function convertArchiNative(source, xmlRuntime = globalThis) {
  const native = new xmlRuntime.DOMParser().parseFromString(source, 'application/xml');
  const parseError = native.getElementsByTagName('parsererror')[0];

  if (parseError) {
    throw new Error('The native Archi file is not valid XML.');
  }

  const root = native.documentElement;

  if (root.namespaceURI !== ARCHI_NS || localName(root) !== 'model') {
    throw new Error('Expected an Archi 5.x native .archimate model.');
  }

  const implementation = xmlRuntime.document
    ? xmlRuntime.document.implementation
    : new xmlRuntime.DOMImplementation();
  const doc = implementation.createDocument(EXCHANGE_NS, 'model');
  const exchange = doc.documentElement;
  exchange.setAttributeNS('http://www.w3.org/2000/xmlns/', 'xmlns:xsi', XSI_NS);
  exchange.setAttributeNS('http://www.w3.org/2000/xmlns/', 'xmlns:am', ARCHIMODEL_NS);
  exchange.setAttribute('identifier', safeId(root.getAttribute('id')) || 'native-model');
  exchange.setAttribute('version', '1.0');

  appendText(doc, exchange, 'name', root.getAttribute('name') || 'ArchiMate model');

  const all = descendants(root, 'element');
  const semantic = all.filter(item => !typeName(item).includes('DiagramModel'));
  const elements = semantic.filter(item => !typeName(item).endsWith('Relationship'));
  const relationships = semantic.filter(item => typeName(item).endsWith('Relationship'));
  const views = all.filter(item => typeName(item).includes('DiagramModel'));
  const conceptsById = new Map(elements.map(element => [
    element.getAttribute('id'),
    {
      name: element.getAttribute('name') || textOf(element, 'name'),
      documentation: textOf(element, 'documentation')
    }
  ]));

  const exchangeElements = doc.createElementNS(EXCHANGE_NS, 'elements');
  elements.forEach(item => {
    const out = doc.createElementNS(EXCHANGE_NS, 'element');
    out.setAttributeNS(XSI_NS, 'xsi:type', typeName(item));
    out.setAttribute('identifier', safeId(item.getAttribute('id')));
    appendText(doc, out, 'name', item.getAttribute('name') || textOf(item, 'name'));
    if (textOf(item, 'documentation')) appendText(doc, out, 'documentation', textOf(item, 'documentation'));
    exchangeElements.appendChild(out);
  });
  exchange.appendChild(exchangeElements);

  const exchangeRelationships = doc.createElementNS(EXCHANGE_NS, 'relationships');
  relationships.forEach(item => {
    const out = doc.createElementNS(EXCHANGE_NS, 'relationship');
    out.setAttributeNS(XSI_NS, 'xsi:type', typeName(item).replace(/Relationship$/, ''));
    out.setAttribute('identifier', safeId(item.getAttribute('id')));
    out.setAttribute('source', safeId(item.getAttribute('source')));
    out.setAttribute('target', safeId(item.getAttribute('target')));
    [ 'accessType', 'isDirected', 'modifier' ].forEach(attribute => {
      const value = item.getAttribute(attribute);

      if (value) out.setAttribute(attribute, value);
    });
    const name = item.getAttribute('name') || textOf(item, 'name');
    if (name) appendText(doc, out, 'name', name);
    exchangeRelationships.appendChild(out);
  });
  exchange.appendChild(exchangeRelationships);

  const viewContainer = doc.createElementNS(EXCHANGE_NS, 'views');
  const diagrams = doc.createElementNS(EXCHANGE_NS, 'diagrams');
  const viewByNativeId = new Map(views.map(nativeView => [
    nativeView.getAttribute('id'),
    safeId(nativeView.getAttribute('id'))
  ]));
  const viewNameByNativeId = new Map(views.map(nativeView => [
    nativeView.getAttribute('id'),
    nativeView.getAttribute('name') || 'Unnamed view'
  ]));
  const viewRecords = [];

  views.forEach(nativeView => {
    const viewId = safeId(nativeView.getAttribute('id'));
    const out = doc.createElementNS(EXCHANGE_NS, 'view');
    out.setAttributeNS(XSI_NS, 'xsi:type', 'Diagram');
    out.setAttribute('identifier', viewId);
    out.setAttribute('name', nativeView.getAttribute('name') || 'Unnamed view');
    out.setAttributeNS(
      ARCHIMODEL_NS,
      'am:connectionRouterType',
      nativeView.getAttribute('connectionRouterType') || '0'
    );
    const viewRecord = { native: nativeView, output: out };
    viewRecords.push(viewRecord);
    diagrams.appendChild(out);
  });

  viewRecords.forEach(({ native: nativeView, output }) => {
    const connections = [];
    const nodeCenters = collectNodeCenters(nativeView);

    direct(nativeView, 'child').forEach(child => {
      convertViewObject(
        doc,
        child,
        output,
        connections,
        viewByNativeId,
        viewNameByNativeId,
        conceptsById,
        nodeCenters,
        nativeView.getAttribute('connectionRouterType') || '0'
      );
    });

    connections.forEach(connection => output.appendChild(connection));
  });

  viewContainer.appendChild(diagrams);
  exchange.appendChild(viewContainer);

  const organizations = doc.createElementNS(EXCHANGE_NS, 'organizations');
  const viewFolder = descendants(root, 'folder')
    .find(folder => folder.getAttribute('type') === 'diagrams');

  if (viewFolder) {
    const rootName = viewFolder.getAttribute('name') || 'Views';
    const rootFolder = convertNativeViewFolder(doc, viewFolder);

    if (rootName.trim().toLocaleLowerCase() === 'views') {
      Array.from(rootFolder.children)
        .filter(child => localName(child) === 'item')
        .forEach(child => organizations.appendChild(child));
    } else {
      organizations.appendChild(rootFolder);
    }
  }

  if (organizations.children.length) exchange.appendChild(organizations);

  const warnings = [];
  if (all.some(item => typeName(item) === 'Note')) warnings.push('native notes');
  if (elements.some(item => direct(item, 'properties').length)) warnings.push('custom element properties');

  const apiElements = elements.map(item => nativeConceptRecord(item));
  const apiRelationships = relationships.map(item => ({
    ...nativeConceptRecord(item),
    source: safeId(item.getAttribute('source')),
    target: safeId(item.getAttribute('target'))
  }));

  return {
    xml: new xmlRuntime.XMLSerializer().serializeToString(doc),
    name: root.getAttribute('name') || 'ArchiMate model',
    counts: { elements: elements.length, relationships: relationships.length, views: views.length },
    warnings,
    model: {
      identifier: safeId(root.getAttribute('id')),
      name: root.getAttribute('name') || 'ArchiMate model',
      elements: apiElements,
      relationships: apiRelationships,
      views: viewRecords.map(({ output, native: nativeView }) => ({
        identifier: output.getAttribute('identifier'),
        name: output.getAttribute('name'),
        connectionRouterType: nativeView.getAttribute('connectionRouterType') || '0'
      }))
    }
  };
}

function nativeConceptRecord(nativeObject) {
  const properties = direct(nativeObject, 'properties')
    .flatMap(container => direct(container, 'property'))
    .map(property => ({
      key: property.getAttribute('key') || property.getAttribute('name') || textOf(property, 'key') || textOf(property, 'name'),
      value: property.getAttribute('value') || textOf(property, 'value') || property.textContent.trim()
    }))
    .filter(property => property.key);
  const extensionAttributes = Array.from(nativeObject.attributes || [])
    .filter(attribute => attribute.namespaceURI
      && attribute.namespaceURI !== ARCHI_NS
      && attribute.namespaceURI !== XSI_NS
      && attribute.namespaceURI !== 'http://www.w3.org/2000/xmlns/')
    .map(attribute => ({
      namespace: attribute.namespaceURI,
      name: attribute.localName || attribute.name,
      value: attribute.value
    }));
  const extensions = properties
    .filter(property => property.key.startsWith('v_ext_'))
    .reduce((result, property) => {
      result[property.key] = property.value;

      return result;
    }, {});

  return {
    identifier: safeId(nativeObject.getAttribute('id')),
    type: typeName(nativeObject),
    name: nativeObject.getAttribute('name') || textOf(nativeObject, 'name'),
    documentation: textOf(nativeObject, 'documentation'),
    accessType: nativeObject.getAttribute('accessType') || undefined,
    isDirected: nativeObject.hasAttribute('isDirected')
      ? nativeObject.getAttribute('isDirected') === 'true'
      : undefined,
    modifier: nativeObject.getAttribute('modifier') || undefined,
    properties,
    ext: { values: extensions, attributes: extensionAttributes }
  };
}

function convertNativeViewFolder(doc, nativeFolder) {
  const folder = doc.createElementNS(EXCHANGE_NS, 'item');
  folder.setAttribute('identifier', `folder-${safeId(nativeFolder.getAttribute('id'))}`);
  appendText(doc, folder, 'label', nativeFolder.getAttribute('name') || 'Views');

  direct(nativeFolder, 'element').forEach(nativeView => {
    const child = doc.createElementNS(EXCHANGE_NS, 'item');
    child.setAttribute('identifierRef', safeId(nativeView.getAttribute('id')));
    folder.appendChild(child);
  });

  direct(nativeFolder, 'folder').forEach(nativeSubfolder => {
    folder.appendChild(convertNativeViewFolder(doc, nativeSubfolder));
  });

  return folder;
}

function convertViewObject(
    doc,
    nativeObject,
    view,
    connections,
    viewByNativeId,
    viewNameByNativeId,
    conceptsById,
    nodeCenters,
    connectionRouterType,
    container = view,
    parentPosition = { x: 0, y: 0 }
) {
  // Archi stores nested child bounds relative to their parent. archimate-js
  // renders every occurrence in canvas coordinates, so accumulate the parent
  // offsets while retaining the containment tree in the Exchange model.
  const nativeType = typeName(nativeObject);
  const id = safeId(nativeObject.getAttribute('id'));
  const bounds = first(nativeObject, 'bounds');

  if (nativeType === 'Connection') {
    const relationship = doc.createElementNS(EXCHANGE_NS, 'connection');
    relationship.setAttributeNS(XSI_NS, 'xsi:type', 'Relationship');
    relationship.setAttribute('identifier', id);
    relationship.setAttribute('source', safeId(nativeObject.getAttribute('source')));
    relationship.setAttribute('target', safeId(nativeObject.getAttribute('target')));
    relationship.setAttribute('relationshipRef', safeId(nativeObject.getAttribute('archimateRelationship')));
    const sourceCenter = nodeCenters.get(nativeObject.getAttribute('source'));
    const targetCenter = nodeCenters.get(nativeObject.getAttribute('target'));
    const bendpoints = direct(nativeObject, 'bendpoint');
    const routingPoints = bendpoints.length
      ? bendpoints.map(point => ({ native: point }))
      : connectionRouterType === '1' && sourceCenter && targetCenter
        ? createManhattanBendpoints(sourceCenter, targetCenter)
        : [];

    routingPoints.forEach((point, index) => {
      const bendpoint = doc.createElementNS(EXCHANGE_NS, 'bendpoint');

      if (point.native && sourceCenter && targetCenter) {
        const weight = (index + 1) / (routingPoints.length + 1);
        const startX = sourceCenter.x + Number(point.native.getAttribute('startX') || 0);
        const startY = sourceCenter.y + Number(point.native.getAttribute('startY') || 0);
        const endX = targetCenter.x + Number(point.native.getAttribute('endX') || 0);
        const endY = targetCenter.y + Number(point.native.getAttribute('endY') || 0);

        bendpoint.setAttribute('x', String(Math.round(startX * (1 - weight) + endX * weight)));
        bendpoint.setAttribute('y', String(Math.round(startY * (1 - weight) + endY * weight)));
      } else if (point.position) {
        bendpoint.setAttribute('x', String(Math.round(point.position.x)));
        bendpoint.setAttribute('y', String(Math.round(point.position.y)));
      }

      relationship.appendChild(bendpoint);
    });
    connections.push(relationship);
    return;
  }

  let nodeType = 'Element';
  if (nativeType === 'Group') nodeType = 'Container';
  else if ([ 'DiagramModelReference', 'DiagramReference', 'ViewReference' ].includes(nativeType)) nodeType = 'Container';
  else if (nativeType === 'Note') nodeType = 'Label';
  else if (nativeType === 'DiagramObject') nodeType = 'Element';
  else if (nativeType && nativeType !== 'DiagramObject' && nativeType !== 'Group') nodeType = 'Label';

  const node = doc.createElementNS(EXCHANGE_NS, 'node');
  node.setAttributeNS(XSI_NS, 'xsi:type', nodeType);
  node.setAttribute('identifier', id);

  if (bounds) {
    const x = parentPosition.x + Number(bounds.getAttribute('x') || 0);
    const y = parentPosition.y + Number(bounds.getAttribute('y') || 0);
    node.setAttribute('x', String(x));
    node.setAttribute('y', String(y));
    node.setAttribute('w', String(Number(bounds.getAttribute('width') || 140)));
    node.setAttribute('h', String(Number(bounds.getAttribute('height') || 70)));
  }

  const concept = first(nativeObject, 'archimateElement');
  const conceptId = nativeObject.getAttribute('archimateElement')
    || concept?.getAttribute('href')?.split('#').pop();
  const nativeTargetId = nativeObject.getAttribute('model');
  const targetViewId = nativeTargetId && viewByNativeId.get(nativeTargetId);
  const targetViewName = nativeTargetId && viewNameByNativeId.get(nativeTargetId);
  const conceptDetails = conceptId && conceptsById.get(conceptId);
  const documentation = textOf(nativeObject, 'documentation') || textOf(nativeObject, 'description')
    || (nativeType === 'DiagramObject' && direct(nativeObject, 'child').length && conceptDetails?.documentation)
    || '';

  if (nodeType === 'Element' && conceptId) node.setAttribute('elementRef', safeId(conceptId));
  if (targetViewId) {
    node.setAttributeNS(ARCHIMODEL_NS, 'am:viewRef', targetViewId);
  }

  let label = '';
  if (targetViewId) {
    label = `${targetViewName} ↗`;
  } else if (nativeType === 'Group') {
    label = nativeObject.getAttribute('name') || nativeObject.getAttribute('label') || textOf(nativeObject, 'label');
  } else if (nativeType === 'Note') {
    label = nativeObject.getAttribute('name')
      || nativeObject.getAttribute('content')
      || textOf(nativeObject, 'content');
  } else if (nodeType === 'Element' && direct(nativeObject, 'child').length && documentation) {
    label = conceptDetails && conceptDetails.name || '';
  }

  if (label && documentation) {
    label += `\n${documentation}`;
  }
  if (label) appendText(doc, node, 'label', label);
  if (documentation) appendText(doc, node, 'documentation', documentation);

  const hasChildren = direct(nativeObject, 'child').length > 0;
  const hasLabel = Boolean(label);

  if ((nodeType === 'Element' && hasChildren) || hasLabel) {
    node.setAttributeNS(ARCHIMODEL_NS, 'am:textAlign', 'center-top');
  }

  container.appendChild(node);
  const position = bounds ? {
    x: parentPosition.x + Number(bounds.getAttribute('x') || 0),
    y: parentPosition.y + Number(bounds.getAttribute('y') || 0)
  } : parentPosition;

  direct(nativeObject, 'child').forEach(child => {
    convertViewObject(
      doc,
      child,
      view,
      connections,
      viewByNativeId,
      viewNameByNativeId,
      conceptsById,
      nodeCenters,
      connectionRouterType,
      node,
      position
    );
  });
  direct(nativeObject, 'sourceConnection').forEach(connection => {
    convertViewObject(
      doc,
      connection,
      view,
      connections,
      viewByNativeId,
      viewNameByNativeId,
      conceptsById,
      nodeCenters,
      connectionRouterType
    );
  });
}

function createManhattanBendpoints(source, target) {
  if (source.x === target.x || source.y === target.y) return [];

  const middleX = (source.x + target.x) / 2;

  return [
    { position: { x: middleX, y: source.y } },
    { position: { x: middleX, y: target.y } }
  ];
}

function collectNodeCenters(nativeView) {
  const centers = new Map();

  function visit(nativeObject, parentPosition) {
    if (typeName(nativeObject) === 'Connection') return;

    const bounds = first(nativeObject, 'bounds');
    const position = bounds ? {
      x: parentPosition.x + Number(bounds.getAttribute('x') || 0),
      y: parentPosition.y + Number(bounds.getAttribute('y') || 0)
    } : parentPosition;

    if (bounds) {
      centers.set(nativeObject.getAttribute('id'), {
        x: position.x + Number(bounds.getAttribute('width') || 140) / 2,
        y: position.y + Number(bounds.getAttribute('height') || 70) / 2
      });
    }

    direct(nativeObject, 'child').forEach(child => visit(child, position));
  }

  direct(nativeView, 'child').forEach(child => visit(child, { x: 0, y: 0 }));

  return centers;
}

function appendText(doc, parent, name, value) {
  const child = doc.createElementNS(EXCHANGE_NS, name);
  child.textContent = value;
  parent.appendChild(child);
  return child;
}

function descendants(parent, name) {
  return Array.from(parent.getElementsByTagName('*')).filter(element => localName(element) === name);
}
