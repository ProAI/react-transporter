import React, {
  useContext,
  useRef,
  useEffect,
  useMemo,
  createElement,
  type FC,
} from 'react';
import TransporterContext from '../TransporterContext';
import createContainerHandler from './createContainerHandler';
import createComponentResolver from './createComponentResolver';
import ErrorBoundary from './ErrorBoundary';
import type Store from '../Store';
import type { ContainerConfig } from '../types';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export default function createContainer<LoadedComponentProps, Props = {}>(
  config: ContainerConfig<LoadedComponentProps, Props>,
): FC<Props> {
  const { component, ...options } = config;

  if (!component) {
    throw new Error('You must define a container "component".');
  }

  const componentResolver = createComponentResolver(
    component,
    options.renderer,
  );

  // A lazy component has no name.
  const { displayName, name: componentName } = component as {
    displayName?: string;
    name?: string;
  };
  const name = displayName || componentName;

  const ContainerHandler = createContainerHandler(componentResolver, {
    ...options,
    name,
  });

  function Container(props: Props & object) {
    const { client, store: parentStore } = useContext(TransporterContext)!;
    const storeRef = useRef<Store | null>(null);

    if (!storeRef.current) {
      componentResolver.resetOnError();
      storeRef.current = client.createStore(parentStore, options.syncMode);
    }

    useEffect(() => {
      storeRef.current!.mount();

      return () => {
        storeRef.current!.unmount();
      };
    }, []);

    const value = useMemo(
      () => ({ client, store: storeRef.current! }),
      [client, storeRef.current],
    );

    const handler = <ContainerHandler {...props} />;

    const container = options.syncMode ? (
      handler
    ) : (
      <React.Suspense
        fallback={options.loading && createElement<any>(options.loading, props)}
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
              storeRef.current!.resetAborted();
            }}
          >
            {container}
          </ErrorBoundary>
        )}
      </TransporterContext.Provider>
    );
  }

  Container.displayName = name ? `Container(${name})` : 'Container';

  return Container as FC<Props>;
}
