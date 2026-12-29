import inherits from 'inherits-browser';

import { assign } from 'min-dash';

import NavigatedViewer from './NavigatedViewer';
import ViewTreeModule from './features/view-tree/ViewTree';

/**
 * A read-only, navigated ArchiMate viewer with a model view tree.
 *
 * @param {Object} [options] configuration options to pass to the viewer
 */
export default function ArchitectureViewer(options) {
  options = assign({}, options, {
    additionalModules: (options && options.additionalModules || []).concat(ViewTreeModule)
  });

  NavigatedViewer.call(this, options);
}

inherits(ArchitectureViewer, NavigatedViewer);
