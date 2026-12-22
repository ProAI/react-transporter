import { useRef, useContext, useSyncExternalStore, createElement } from 'react';
import { isServer } from '../constants';
import TransporterContext from '../TransporterContext';
import Resource from '../resources/Resource';
import QuerySkippedError from '../errors/QuerySkippedError';
import getErrorProps from './getErrorProps';

export default function createContainerHandler(componentResolver, options) {
  const resolveData = options.data || (() => undefined);

  /* eslint-disable react/prop-types */
  function ContainerHandler(props) {
    const async = useRef(false);
    const { client, store } = useContext(TransporterContext);

    useSyncExternalStore(store.subscribe, store.getSnapshot, () => null);

    try {
      const [resolvedProps, Component] = options.syncMode
        ? [resolveData(store, props), componentResolver.resolve()]
        : Resource.all([
            () => resolveData(store, props),
            () => componentResolver.resolve(),
          ]);

      if (options.waitForAll) {
        store.waitForAll();
      }

      return createElement(Component, resolvedProps);
    } catch (rawError) {
      // A query that does not run on the server: render the loading component,
      // so that the query will be loaded on the client.
      if (isServer && rawError instanceof QuerySkippedError) {
        if (client.onSkip) {
          client.onSkip({ query: rawError.queryName, container: options.name });
        }

        return options.loading && createElement(options.loading, props);
      }

      const error = client.formatContainerError
        ? client.formatContainerError(rawError)
        : rawError;

      // If not on the server, errors will be handled by the error boundary.
      if (!isServer) {
        throw error;
      }

      // Error is not an error, but a suspense resource.
      if (error instanceof Promise) {
        if (!async.current) {
          async.current = true;
        }

        // Re-throw suspense resource
        throw error;
      }

      // If an error occured after loading an async resource, we render the
      // loading component, so that the resource will be loaded on the client
      // again.
      if (async.current) {
        return options.loading && createElement(options.loading, props);
      }

      // Re-throw error if container should throw.
      if (options.throwOnError) {
        throw error;
      }

      // Render error page for server side rendering errors, because error boundaries are not
      // working on server side. Reset is a noop on the server.
      return (
        options.error &&
        createElement(
          options.error,
          getErrorProps(props, error, () => {}),
        )
      );
    }
  }
  /* eslint-enable */

  return ContainerHandler;
}
