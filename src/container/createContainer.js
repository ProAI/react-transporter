import React, {
  useContext,
  useRef,
  useEffect,
  useMemo,
  createElement,
} from 'react';
import TransporterContext from '../TransporterContext';
import createContainerHandler from './createContainerHandler';
import createComponentResolver from './createComponentResolver';
import ErrorBoundary from './ErrorBoundary';

export default function createContainer(config) {
  const { component, ...options } = config;

  if (!component) {
    throw new Error('You must define a container "component".');
  }

  const componentResolver = createComponentResolver(
    component,
    options.renderer,
  );

  const name = component.displayName || component.name;

  const ContainerHandler = createContainerHandler(componentResolver, {
    ...options,
    name,
  });

  function Container(props) {
    const { client, store: parentStore } = useContext(TransporterContext);
    const storeRef = useRef(null);

    if (!storeRef.current) {
      componentResolver.resetOnError();
      storeRef.current = client.createStore(parentStore, options.syncMode);
    }

    useEffect(() => {
      storeRef.current.mount();

      return () => {
        storeRef.current.unmount();
      };
    }, []);

    const value = useMemo(
      () => ({ client, store: storeRef.current }),
      [client, storeRef.current],
    );

    const handler = <ContainerHandler {...props} />;

    const container = options.syncMode ? (
      handler
    ) : (
      <React.Suspense
        fallback={options.loading && createElement(options.loading, props)}
      >
        {handler}
      </React.Suspense>
    );

    return (
      <TransporterContext.Provider value={value}>
        {options.throwOnError ? (
          container
        ) : (
          <ErrorBoundary
            fallbackRender={options.error}
            fallbackProps={props}
            onReset={() => {
              componentResolver.resetOnError();
              storeRef.current.resetAborted();
            }}
          >
            {container}
          </ErrorBoundary>
        )}
      </TransporterContext.Provider>
    );
  }

  Container.displayName = name ? `Container(${name})` : 'Container';

  return Container;
}
