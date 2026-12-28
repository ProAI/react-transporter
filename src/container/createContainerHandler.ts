import { useRef, useContext, useSyncExternalStore, createElement } from 'react';
import { isServer } from '../constants';
import TransporterContext from '../TransporterContext';
import Resource from '../resources/Resource';
import QuerySkippedError from '../errors/QuerySkippedError';
import getErrorProps from './getErrorProps';
import type { ComponentResolver } from './createComponentResolver';
import type { ContainerConfig } from '../types';

type ContainerHandlerOptions = Omit<ContainerConfig<any, any>, 'component'> & {
  name: string | undefined;
};

export default function createContainerHandler(
  componentResolver: ComponentResolver,
  options: ContainerHandlerOptions,
) {
  const resolveData = options.data || (() => undefined);

  function ContainerHandler(props: object) {
    const async = useRef(false);
    const { client, store } = useContext(TransporterContext)!;

    // The server snapshot is the same as the client snapshot. With a different one,
    // React re-renders synchronously right after hydration, and a Suspense
    // boundary below that is still hydrating switches to its fallback.
    useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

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
      // so that the query will be loaded on the client. The client does the
      // same during hydration, until the query has loaded.
      if (rawError instanceof QuerySkippedError) {
        if (isServer && client.onSkip) {
          client.onSkip({ query: rawError.queryName, container: options.name });
        }

        return options.loading && createElement(options.loading, props);
      }

      // A promise is not an error, but a suspense resource.
      const error =
        client.formatContainerError && !(rawError instanceof Promise)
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

  return ContainerHandler;
}
