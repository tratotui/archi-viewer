export function installViewReferenceNavigation(viewer, onError = () => {}) {
  viewer.get('eventBus').on('element.click', event => {
    const targetView = event.element.businessObject && event.element.businessObject.viewRef;

    if (targetView) {
      viewer.openView(targetView).catch(onError);
    }
  });
}
