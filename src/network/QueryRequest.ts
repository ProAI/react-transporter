import DataSet from './DataSet';
import QueryCache from './QueryCache';
import createRequest from './createRequest';
import getRequestKey from '../getRequestKey';
import { isServer, FULFILLED } from '../constants';
import SyncResource from '../resources/SyncResource';
import ProxyResource from '../resources/ProxyResource';
import Resource from '../resources/Resource';
import QuerySkippedError from '../errors/QuerySkippedError';
import type Store from '../Store';
import type Transporter from '../Transporter';
import type { QueryOptions, TypedDocumentNode, Variables } from '../types';
import type { DataSetValues, RequestResource, Response } from './types';

export default class QueryRequest {
  client: Transporter;

  ast: TypedDocumentNode;

  options: QueryOptions;

  // Identifies the data of the request: query name and variables (see
  // getRequestKey()). Null for a request without a name.
  key: string | null;

  shouldCacheResponse: boolean;

  // Set by handleRequest().
  resource!: RequestResource;

  selectors: unknown[] = [];

  loading = false;

  aborted = false;

  // Whether the request has failed. A failed request stays aborted.
  failed = false;

  // Whether the request has been unmounted. React can clean up the effects of
  // a container and set them up again, e.g. in StrictMode or when an
  // <Activity> is hidden and shown again, so a request can be mounted again.
  unmounted = false;

  // Whether the query does not run on the server (see ssr option). On the
  // client a query that the server has skipped is read as on the server until
  // it has loaded, so that hydration renders the same loading components as the
  // server instead of suspending.
  skipped = false;

  mounted = false;

  // The stores that have mounted the request. Containers that render the same
  // query before one of them has mounted can share a request, so it is
  // unmounted when the last of them unmounts it.
  owners = new Set<Store | undefined>();

  interval: ReturnType<typeof setInterval> | null = null;

  cache: QueryCache | null = null;

  // initialData is the data of the query, if it has already been loaded. Then
  // the request does not run.
  constructor(
    client: Transporter,
    ast: TypedDocumentNode,
    options: QueryOptions = {},
    shouldCacheResponse = false,
    initialData: DataSetValues | null = null,
  ) {
    this.client = client;
    this.ast = ast;
    this.options = options;
    this.key = options.name
      ? getRequestKey(options.name, options.variables)
      : null;
    this.shouldCacheResponse = shouldCacheResponse;

    // Set response from cache or start a new request.
    this.handleRequest(initialData);
  }

  handleRequest = (initialData: DataSetValues | null) => {
    // The cache holds the data extracted on the server (hydration). It is not
    // used on the server itself.
    const hydratedData = !isServer && this.key && this.client.cache[this.key];

    const cachedResponse = initialData || hydratedData;

    if (cachedResponse) {
      this.resource = new SyncResource(cachedResponse);
      this.handleResponse({ data: cachedResponse }, true);

      // Delete cache after first use, so that it is only used on first render.
      if (hydratedData) {
        delete this.client.cache[this.key!];
      }
    } else {
      this.loading = true;

      // Do not start a request on server if SSR is disabled for this query.
      if (isServer && !this.client.runsOnServer(this.ast)) {
        this.skipped = true;
        this.resource = new ProxyResource(this.options.name!);

        // Tells the client that the server has rendered without the data (see
        // extract()).
        if (this.key) {
          this.client.skippedKeys.add(this.key);
        }
      } else {
        // The server has skipped the query, if the cache has null for it.
        this.skipped =
          !isServer && !!this.key && this.client.cache[this.key] === null;

        const resource = new Resource<Response>(() =>
          createRequest(this.client, this.ast, this.options.variables),
        );

        this.resource = resource;

        // Handle fulfilled and rejected promise
        resource.promise.then(
          (res) => {
            this.loading = false;
            this.endSkip();

            this.handleResponse(res);
          },
          () => {
            const wasSkipped = this.skipped;

            this.loading = false;
            this.endSkip();
            this.fail();

            // The containers that rendered their loading component instead
            // render the error.
            if (wasSkipped) {
              this.client.refresh();
            }
          },
        );
      }
    }
  };

  // The interval runs while the request is mounted.
  startInterval = () => {
    if (isServer || !this.options.refetchInterval || this.interval) {
      return;
    }

    this.interval = setInterval(this.refetch, this.options.refetchInterval);
  };

  stopInterval = () => {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }
  };

  refetch = () => {
    // Wait for the running request, so that requests do not overlap.
    if (this.loading || this.aborted) {
      return;
    }

    const background = this.options.refetchIntervalInBackground;

    this.loading = true;

    const resource = new Resource<Response>(() =>
      createRequest(this.client, this.ast, this.options.variables),
    );

    if (!background) {
      this.resource = resource;
      this.cache = null;

      // Without data, the request cannot be updated. It is added again with
      // the response.
      this.client.queries.delete(this);

      // Commit update
      this.client.refresh();
    }

    // Handle fulfilled and rejected promise
    resource.promise.then(
      (res) => {
        this.loading = false;

        if (background) {
          this.resource = resource;
        }

        this.handleResponse(res);
      },
      () => {
        this.loading = false;

        // A failed refetch in the background keeps the current data, and the
        // next refetch tries again.
        if (!background) {
          this.fail();
        }
      },
    );
  };

  // Ends reading a query that the server has skipped as on the server.
  endSkip = () => {
    if (!this.skipped) {
      return;
    }

    this.skipped = false;

    // Requests that start later run as usual.
    delete this.client.cache[this.key!];
  };

  fail = () => {
    this.aborted = true;
    this.failed = true;

    this.stopInterval();
  };

  handleResponse = (res: Response, fromCache = false) => {
    if (this.aborted) {
      return;
    }

    const data = new DataSet(res.data);

    if (!this.cache) {
      // Create cache
      this.cache = new QueryCache(this, data);
    } else {
      // Update cache with the response of a refetch in the background. This
      // updates the roots and adds new entities, too.
      this.cache.addUpdate(data);
    }

    // Update client data
    if (!isServer && !fromCache) {
      const updateData = new DataSet({ entities: data.entities });
      this.client.queries.forEach((query) => {
        if (query !== this) {
          query.cache!.addUpdate(updateData);
        }
      });
    }

    // Add result to client
    if (this.shouldCacheResponse) {
      this.client.queries.add(this);
    }

    // Commit update
    if (!isServer && !fromCache) {
      this.client.refresh();
    }
  };

  read = () => {
    // A query that does not run on the server (or that the server has skipped,
    // during hydration): the container renders its loading component.
    if (this.skipped) {
      throw new QuerySkippedError(this.options.name!);
    }

    this.resource.read();
  };

  isEqual = (ast: TypedDocumentNode, variables?: Variables) => {
    return (
      this.ast === ast &&
      getRequestKey('', this.options.variables) === getRequestKey('', variables)
    );
  };

  isAborted = () => {
    return this.aborted;
  };

  sync = () => {
    if (this.loading || this.aborted) {
      return;
    }

    this.cache!.commit();
  };

  mount = (owner?: Store) => {
    this.owners.add(owner);
    this.mounted = true;

    if (this.unmounted) {
      this.unmounted = false;
      this.revive();
    }

    if (!this.failed) {
      this.startInterval();
    }
  };

  // Undoes unmount() for a request that is mounted again.
  revive = () => {
    if (this.failed) {
      return;
    }

    this.aborted = false;

    if (this.cache) {
      // Add result to client again
      if (this.shouldCacheResponse) {
        this.client.queries.add(this);
      }
    } else if (this.resource.status === FULFILLED) {
      // The response arrived while the request was unmounted.
      this.handleResponse(this.resource.response);
    }
  };

  // Without an owner, e.g. for a request that no store has mounted, the
  // request is unmounted directly.
  unmount = (owner?: Store) => {
    this.owners.delete(owner);

    if (this.owners.size > 0) {
      return;
    }

    this.mounted = false;
    this.aborted = true;
    this.unmounted = true;

    this.stopInterval();

    // Delete resource from client
    this.client.queries.delete(this);
  };
}
