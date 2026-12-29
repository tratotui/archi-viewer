import { getViews } from '../../util/ModelUtil';

/**
 * A model view tree that opens views in the read-only canvas.
 *
 * @param {EventBus} eventBus
 * @param {Canvas} canvas
 * @param {ArchimateJS} archimatejs
 */
function ViewTree(eventBus, canvas, archimatejs) {
  var container = canvas.getContainer(),
      tree = document.createElement('aside'),
      filterLabel = document.createElement('label'),
      filter = document.createElement('input'),
      content = document.createElement('div'),
      filterText = '';

  tree.className = 'archimate-view-tree';
  tree.setAttribute('aria-label', 'Model views');

  filterLabel.className = 'archimate-view-tree__filter-label';
  filterLabel.textContent = 'Filter views';
  filter.type = 'search';
  filter.className = 'archimate-view-tree__filter';
  filter.placeholder = 'Type a view name';
  filter.setAttribute('aria-label', 'Filter views');
  filterLabel.appendChild(filter);

  content.className = 'archimate-view-tree__content';
  tree.append(filterLabel, content);

  if (window.getComputedStyle(container).position === 'static') {
    container.style.position = 'relative';
  }

  container.appendChild(tree);

  filter.addEventListener('input', function() {
    filterText = filter.value.trim();
    render(content, archimatejs.getModel(), currentViewId(archimatejs), null, filterText);
  });

  tree.addEventListener('click', function(event) {
    var button = event.target.closest('[data-view-id]');

    if (!button) {
      return;
    }

    tree.removeAttribute('data-error');
    archimatejs.openView(button.getAttribute('data-view-id')).catch(function(error) {
      tree.setAttribute('data-error', error.message);
      render(content, archimatejs.getModel(), currentViewId(archimatejs), error.message, filterText);
    });
  });

  eventBus.on('view.opened', function(event) {
    render(content, event.model, event.view && event.view.identifier, null, filterText);
  });
}

ViewTree.$inject = [ 'eventBus', 'canvas', 'archimatejs' ];

function currentViewId(archimatejs) {
  var view = archimatejs.getCurrentView();

  return view && view.identifier;
}

function render(content, model, currentViewId, error, filterText) {
  var query = (filterText || '').toLocaleLowerCase(),
      views = getViews(model).slice().sort(compareViews),
      viewsById = new Map(),
      seen = new Set(),
      rootList = document.createElement('ul');

  content.replaceChildren();

  if (error) {
    var errorMessage = document.createElement('p');

    errorMessage.className = 'archimate-view-tree__error';
    errorMessage.setAttribute('role', 'alert');
    errorMessage.textContent = error;
    content.appendChild(errorMessage);
  }

  views.forEach(function(view) {
    viewsById.set(view.identifier, view);
  });

  rootList.setAttribute('role', 'tree');

  var rootItems = normalize(model && model.organizations).reduce(function(items, organization) {
    return items.concat(normalize(organization.item));
  }, []).reduce(function(items, item) {
    if (!getReferenceId(item) && item.label && item.label.trim().toLocaleLowerCase() === 'views') {
      return items.concat(normalize(item.item));
    }

    items.push(item);

    return items;
  }, []);

  sortOrganizationItems(rootItems, viewsById).forEach(function(item) {
    var node = renderOrganizationItem(item, viewsById, seen, currentViewId, query);

    if (node) {
      rootList.appendChild(node);
    }
  });

  views.forEach(function(view) {
    if (!seen.has(view.identifier) && matches(view.name || view.identifier, query)) {
      rootList.appendChild(renderViewItem(view, currentViewId));
    }
  });

  if (rootList.children.length) {
    content.appendChild(rootList);
  } else if (!views.length) {
    var empty = document.createElement('p');

    empty.className = 'archimate-view-tree__empty';
    empty.textContent = 'This model has no views.';
    content.appendChild(empty);
  } else {
    var noMatches = document.createElement('p');

    noMatches.className = 'archimate-view-tree__empty';
    noMatches.textContent = 'No views match your filter.';
    content.appendChild(noMatches);
  }
}

function renderOrganizationItem(item, viewsById, seen, currentViewId, query, includeAll) {
  var referenceId = typeof item.identifierRef === 'string'
    ? item.identifierRef
    : item.identifierRef && item.identifierRef.identifier;

  if (referenceId && viewsById.has(referenceId)) {
    seen.add(referenceId);
    var referencedView = viewsById.get(referenceId);

    return includeAll || matches(referencedView.name || referencedView.identifier, query)
      ? renderViewItem(referencedView, currentViewId)
      : null;
  }

  var label = item.label || item.identifier || 'Folder',
      folderMatches = matches(label, query),
      children = sortOrganizationItems(item.item, viewsById).map(function(child) {
    return renderOrganizationItem(child, viewsById, seen, currentViewId, query, includeAll || folderMatches);
  }).filter(Boolean);

  if (!children.length) {
    return null;
  }

  var listItem = document.createElement('li'),
      details = document.createElement('details'),
      summary = document.createElement('summary'),
      group = document.createElement('ul');

  listItem.setAttribute('role', 'treeitem');
  details.open = true;
  summary.textContent = label;
  group.setAttribute('role', 'group');

  children.forEach(function(child) {
    group.appendChild(child);
  });

  details.appendChild(summary);
  details.appendChild(group);
  listItem.appendChild(details);

  return listItem;
}

function normalize(value) {
  if (!value) {
    return [];
  }

  return Array.isArray(value) ? value : [ value ];
}

function compareViews(a, b) {
  return (a.name || a.identifier || '').localeCompare(b.name || b.identifier || '', undefined, { sensitivity: 'base' });
}

function sortOrganizationItems(items, viewsById) {
  var folders = [],
      views = [];

  normalize(items).forEach(function(item) {
    var referenceId = getReferenceId(item);

    if (referenceId && viewsById.has(referenceId)) {
      views.push(item);
    } else {
      folders.push(item);
    }
  });

  function compareItems(a, b) {
    return organizationItemName(a, viewsById)
      .localeCompare(organizationItemName(b, viewsById), undefined, { sensitivity: 'base' });
  }

  return folders.sort(compareItems).concat(views.sort(compareItems));
}

function getReferenceId(item) {
  return typeof item.identifierRef === 'string'
    ? item.identifierRef
    : item.identifierRef && item.identifierRef.identifier;
}

function organizationItemName(item, viewsById) {
  var referenceId = getReferenceId(item);

  if (referenceId && viewsById && viewsById.has(referenceId)) {
    var view = viewsById.get(referenceId);

    return view.name || view.identifier || '';
  }

  return item.label || item.identifier || '';
}

function matches(value, query) {
  return !query || String(value || '').toLocaleLowerCase().includes(query);
}

function renderViewItem(view, currentViewId) {
  var listItem = document.createElement('li'),
      button = document.createElement('button');

  listItem.setAttribute('role', 'treeitem');
  button.type = 'button';
  button.className = 'archimate-view-tree__view';
  button.setAttribute('data-view-id', view.identifier);
  button.textContent = view.name || view.identifier || 'Unnamed view';

  if (view.identifier === currentViewId) {
    button.setAttribute('aria-current', 'page');
  }

  listItem.appendChild(button);

  return listItem;
}

export default {
  __init__: [ 'viewTree' ],
  viewTree: [ 'type', ViewTree ]
};
