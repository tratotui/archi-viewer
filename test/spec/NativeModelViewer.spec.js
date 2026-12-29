import { describe, it, expect } from 'vitest';

import ArchitectureViewer from '../../lib/ArchitectureViewer';
import nativeXML from '../../examples-archi-files/singlefile-repo.archimate?raw';
import { convertArchiNative } from '../../app/native-to-exchange';
import { installViewReferenceNavigation } from '../../app/view-reference-navigation';
import { createContainer } from '../helper';

describe('native Archi v2 MVP conversion', () => {

  it('preserves native Access relationship attributes', () => {
    const typedNativeXml = nativeXML.replace(
      'id="880" source="855" target="837"',
      'id="880" source="855" target="837" accessType="Write"'
    );
    const converted = convertArchiNative(typedNativeXml);
    const exchange = new DOMParser().parseFromString(converted.xml, 'application/xml');
    const relationship = exchange.querySelector('relationships > relationship[identifier="id-880"]');

    expect(relationship.getAttribute('accessType')).toBe('Write');
  });

  it('converts and renders the supplied single-file model', async () => {
    const converted = convertArchiNative(nativeXML);
    const viewer = new ArchitectureViewer({ container: createContainer() });

    expect(converted.name).toBe('Archisurance');
    expect(converted.counts).toEqual({
      elements: 125,
      relationships: 181,
      views: 18
    });

    const exchangeDocument = new DOMParser().parseFromString(converted.xml, 'application/xml');
    expect(Array.from(exchangeDocument.querySelectorAll('organizations > item > label'))
      .some(label => label.textContent === 'Views')).toBe(false);
    const group = Array.from(exchangeDocument.getElementsByTagName('node'))
      .find(node => node.getAttribute('identifier') === 'id-4233');
const nestedElement = Array.from(group.children)
      .find(node => node.getAttribute('identifier') === 'id-4236');

    expect(group.getAttribute('x')).toBe('154');
    expect(group.getAttribute('y')).toBe('254');
    expect(group.getAttribute('w')).toBe('680');
    expect(group.getAttribute('h')).toBe('100');
    expect(nestedElement).toBeTruthy();
    expect(nestedElement.getAttribute('x')).toBe('174');
    expect(nestedElement.getAttribute('y')).toBe('274');
    expect(group.getAttributeNS('https://archimodel.net/xsd/1.0/', 'textAlign')).toBe('center-top');

    const namedGroup = Array.from(exchangeDocument.getElementsByTagName('node'))
      .find(node => node.getAttribute('identifier') === 'id-3924');

    expect(namedGroup.getAttribute('xsi:type')).toBe('Container');
    expect(namedGroup.getAttributeNS('https://archimodel.net/xsd/1.0/', 'textAlign')).toBe('center-top');

    await viewer.importXML(converted.xml);

    expect(viewer.getModel().elements.element).toHaveLength(125);
    expect(viewer.getModel().relationships.relationship).toHaveLength(181);
    await viewer.openView('id-4224');
    expect(viewer.getCurrentView().name).toBe('Business Cooperation View');
    expect(viewer.get('elementRegistry').getAll().length).toBeGreaterThan(10);
    expect(viewer.get('elementRegistry').get('id-4236')).toMatchObject({ x: 174, y: 274 });
    expect(viewer.get('elementRegistry').get('id-4233').style)
      .toMatchObject({ textAlignment: 'center', textPosition: 'top' });

    await viewer.openView('id-3893');
    const groupShape = viewer.get('elementRegistry').get('id-3924');

    expect(groupShape).toBeTruthy();
    expect(groupShape.businessObject.label).toContain('Intermediary');
    expect(groupShape.text).toContain('Intermediary');
    expect(viewer.get('elementRegistry').getGraphics(groupShape).textContent).toContain('Intermediary');

    await viewer.openView('id-3641');
    const referenceShape = viewer.get('elementRegistry').get('id-3657');

    expect(referenceShape.businessObject.viewRef).toBe('id-3944');
    expect(referenceShape.text).toContain('Application Structure View');

    installViewReferenceNavigation(viewer);
    viewer.get('eventBus').fire('element.click', { element: referenceShape });
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(viewer.getCurrentView().identifier).toBe('id-3944');
    const accessConnection = viewer.get('elementRegistry').get('id-3962');
    const accessVisual = viewer.get('elementRegistry').getGraphics(accessConnection).querySelector('.djs-visual');

    expect(accessConnection.type).toBe('Access');
    expect(accessVisual.innerHTML).toContain('marker-end');
    expect(accessVisual.innerHTML).toContain('opened-end');

    await viewer.openView('id-3722');
    const routedConnection = viewer.get('elementRegistry').get('id-3757');

    expect(routedConnection.waypoints.some(point => point.x === 578 && point.y === 433)).toBe(true);

    const orthogonalConnection = viewer.get('elementRegistry').get('id-3753');

    expect(orthogonalConnection.waypoints[0].x).toBe(140);
    expect(orthogonalConnection.waypoints[0].y).toBeCloseTo(61, 0);
    expect(orthogonalConnection.waypoints.at(-1).x).toBe(610);
    expect(orthogonalConnection.waypoints.at(-1).y).toBe(62);

    viewer.destroy();
  });

  it('places a labeled native note at the top center', () => {
    const noteModel = `<archimate:model xmlns:archimate="http://www.archimatetool.com/archimate"
        xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" name="Note model" id="note-model">
      <folder name="Views" id="views" type="diagrams">
        <element xsi:type="archimate:ArchimateDiagramModel" name="Notes" id="notes-view">
          <child xsi:type="archimate:Note" id="note-1">
            <bounds x="10" y="20" width="180" height="90"/>
            <content>Important note</content>
          </child>
          <child xsi:type="archimate:Group" id="group-1" name="Service boundary">
            <bounds x="220" y="20" width="220" height="120"/>
            <documentation>Services managed by the partner.</documentation>
          </child>
        </element>
      </folder>
    </archimate:model>`;
    const converted = convertArchiNative(noteModel);
    const exchangeDocument = new DOMParser().parseFromString(converted.xml, 'application/xml');
    const note = exchangeDocument.querySelector('node[identifier="note-1"]');

    expect(note.getAttribute('xsi:type')).toBe('Label');
    expect(note.querySelector('label')?.textContent).toBe('Important note');
    expect(note.getAttributeNS('https://archimodel.net/xsd/1.0/', 'textAlign')).toBe('center-top');

    const group = exchangeDocument.querySelector('node[identifier="group-1"]');

    expect(group.querySelector('label')?.textContent)
      .toBe('Service boundary\nServices managed by the partner.');
    expect(group.querySelector('documentation')?.textContent)
      .toBe('Services managed by the partner.');
  });

  it('converts native relative bendpoints into absolute line waypoints', () => {
    const relationshipModel = `<archimate:model xmlns:archimate="http://www.archimatetool.com/archimate"
        xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" name="Connections" id="connection-model">
      <folder name="Elements" id="elements" type="elements">
        <element xsi:type="archimate:BusinessActor" id="actor-a" name="A"/>
        <element xsi:type="archimate:BusinessActor" id="actor-b" name="B"/>
      </folder>
      <folder name="Relations" id="relations" type="relations">
        <element xsi:type="archimate:AssociationRelationship" id="rel-1" source="actor-a" target="actor-b"/>
      </folder>
      <folder name="Views" id="views" type="diagrams">
        <element xsi:type="archimate:ArchimateDiagramModel" name="Connections" id="view-1"
            connectionRouterType="1">
          <child xsi:type="archimate:DiagramObject" id="diag-a" archimateElement="actor-a">
            <bounds x="10" y="20" width="100" height="40"/>
            <sourceConnection xsi:type="archimate:Connection" id="conn-1"
                source="diag-a" target="diag-b" archimateRelationship="rel-1">
              <bendpoint startX="20" startY="10" endX="-10" endY="-20"/>
              <bendpoint startX="0" startY="30" endX="20" endY="10"/>
            </sourceConnection>
          </child>
          <child xsi:type="archimate:DiagramObject" id="diag-b" archimateElement="actor-b">
            <bounds x="300" y="200" width="80" height="60"/>
            <sourceConnection xsi:type="archimate:Connection" id="conn-2"
                source="diag-b" target="diag-a" archimateRelationship="rel-1"/>
          </child>
        </element>
      </folder>
    </archimate:model>`;
    const converted = convertArchiNative(relationshipModel);
    const exchangeDocument = new DOMParser().parseFromString(converted.xml, 'application/xml');
    const connection = exchangeDocument.querySelector('connection[identifier="conn-1"]');
    const manhattanConnection = exchangeDocument.querySelector('connection[identifier="conn-2"]');
    const view = exchangeDocument.querySelector('view[identifier="view-1"]');

    expect(view.getAttributeNS('https://archimodel.net/xsd/1.0/', 'connectionRouterType')).toBe('1');
    expect(Array.from(connection.querySelectorAll('bendpoint')).map(point => [
      point.getAttribute('x'),
      point.getAttribute('y')
    ])).toEqual([
      [ '163', '103' ],
      [ '260', '183' ]
    ]);
    expect(Array.from(manhattanConnection.querySelectorAll('bendpoint')).map(point => [
      point.getAttribute('x'),
      point.getAttribute('y')
    ])).toEqual([
      [ '200', '230' ],
      [ '200', '40' ]
    ]);
  });
});
