import { describe, it, expect } from 'vitest';

import ArchitectureViewer from '../../lib/ArchitectureViewer';

import simpleModel from '../fixtures/simple-model.xml?raw';

import { createContainer, drawnElements } from '../helper';

async function open(xml = simpleModel) {
  const container = createContainer(),
        viewer = new ArchitectureViewer({ container });

  await viewer.importXML(xml);

  return { container, viewer };
}

describe('ArchitectureViewer view tree', () => {

  it('shows only views and opens the selected view', async () => {
    const { container, viewer } = await open();
    const tree = container.querySelector('.archimate-view-tree');
    const viewButton = tree.querySelector('[data-view-id="view-2"]');

    expect(tree).not.toBeNull();
    expect(tree.getAttribute('aria-label')).toBe('Model views');
    expect(tree.textContent).toContain('Main View');
    expect(tree.textContent).toContain('Application View');
    expect(tree.textContent).not.toContain('Business Actor');
    expect(viewButton).not.toBeNull();

    const viewNames = Array.from(tree.querySelectorAll('[data-view-id]')).map(button => button.textContent);

    expect(viewNames).toEqual([ 'Application View', 'Main View' ]);

    const opened = new Promise(resolve => viewer.on('view.opened', resolve));

    viewButton.click();
    await opened;

    const selectedView = tree.querySelector('[data-view-id="view-2"]');

    expect(viewer.getCurrentView().identifier).toBe('view-2');
    expect(drawnElements(viewer).map(element => element.id)).toContain('view-2-app');
    expect(selectedView.getAttribute('aria-current')).toBe('page');

    viewer.destroy();
  });

  it('organizes views into nested folders and lists ungrouped views', async () => {
    const withOrganizations = simpleModel.replace(
      '</model>',
      '<organizations><item identifier="product"><label>Products</label><item identifierRef="view-1"/><item identifier="detailed"><label>Detailed</label><item identifierRef="view-2"/></item></item></organizations></model>'
    );
    const { container, viewer } = await open(withOrganizations);
    const tree = container.querySelector('.archimate-view-tree');
    const folder = Array.from(tree.querySelectorAll('summary')).find(summary => summary.textContent === 'Products');

    expect(folder).toBeTruthy();
    expect(folder.parentElement.querySelector('[data-view-id="view-1"]')).toBeTruthy();
    expect(folder.parentElement.querySelector('[data-view-id="view-2"]')).toBeTruthy();

    viewer.destroy();
  });

  it('lists alphabetized folders before alphabetized single views', async () => {
    const withUnsortedItems = simpleModel
      .replace(
        '</diagrams>',
        '<view xsi:type="Diagram" identifier="view-3"><name>Database View</name></view>' +
          '<view xsi:type="Diagram" identifier="view-4"><name>Cache View</name></view></diagrams>'
      )
      .replace(
        '</model>',
        '<organizations>' +
          '<item identifierRef="view-1"/>' +
          '<item identifier="z-folder"><label>Zulu Folder</label><item identifierRef="view-2"/></item>' +
          '<item identifier="a-folder"><label>Alpha Folder</label>' +
            '<item identifierRef="view-3"/>' +
            '<item identifier="nested-folder"><label>Aardvark Folder</label><item identifierRef="view-4"/></item>' +
          '</item>' +
        '</organizations></model>'
      );
    const { container, viewer } = await open(withUnsortedItems);
    const tree = container.querySelector('.archimate-view-tree');
    const rootList = tree.querySelector('.archimate-view-tree__content > ul[role="tree"]');
    const rootNames = Array.from(rootList.children).map(item =>
      item.querySelector(':scope > details > summary')?.textContent
      || item.querySelector(':scope > button')?.textContent
    );

    expect(rootNames).toEqual([ 'Alpha Folder', 'Zulu Folder', 'Main View' ]);
    expect(Array.from(tree.querySelectorAll('[data-view-id]')).map(button => button.textContent))
      .toEqual([ 'Cache View', 'Database View', 'Application View', 'Main View' ]);

    viewer.destroy();
  });

  it('flattens the generic Views root but preserves actual view folders', async () => {
    const withViewsRoot = simpleModel.replace(
      '</model>',
      '<organizations><item identifier="views-root"><label>Views</label><item identifierRef="view-1"/><item identifier="products"><label>Products</label><item identifierRef="view-2"/></item></item></organizations></model>'
    );
    const { container, viewer } = await open(withViewsRoot);
    const tree = container.querySelector('.archimate-view-tree');

    expect(tree.querySelector('h2')).toBeNull();
    expect(Array.from(tree.querySelectorAll('summary')).map(summary => summary.textContent)).toEqual([ 'Products' ]);
    expect(tree.querySelector('[data-view-id="view-1"]')).toBeTruthy();
    expect(tree.querySelector('[data-view-id="view-2"]')).toBeTruthy();

    viewer.destroy();
  });

  it('uses text content for view names', async () => {
    const unsafeName = simpleModel.replace('Main View', '&lt;img src=x onerror=alert(1)&gt;');
    const { container, viewer } = await open(unsafeName);
    const tree = container.querySelector('.archimate-view-tree');

    expect(tree.querySelector('img')).toBeNull();
    expect(tree.textContent).toContain('<img src=x onerror=alert(1)>');

    viewer.destroy();
  });

  it('filters views by name without displaying model elements', async () => {
    const { container, viewer } = await open();
    const tree = container.querySelector('.archimate-view-tree');
    const filter = tree.querySelector('input[type="search"]');

    expect(filter).not.toBeNull();
    expect(filter.getAttribute('aria-label')).toBe('Filter views');

    filter.value = 'application';
    filter.dispatchEvent(new Event('input', { bubbles: true }));

    expect(Array.from(tree.querySelectorAll('[data-view-id]')).map(button => button.textContent))
      .toEqual([ 'Application View' ]);
    expect(tree.textContent).not.toContain('Business Actor');

    filter.value = 'missing';
    filter.dispatchEvent(new Event('input', { bubbles: true }));
    expect(tree.textContent).toContain('No views match your filter.');

    viewer.destroy();
  });
});
