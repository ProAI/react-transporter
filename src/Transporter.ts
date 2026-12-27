import QueryRequest from './network/QueryRequest';
import MutationRequest from './network/MutationRequest';
import DataSet from './network/DataSet';
import applyUpdater from './network/applyUpdater';
import Store from './Store';
import getQueryName from './getQueryName';
import getRequestKey from './getRequestKey';
import { isServer } from './constants';
import type { ExecuteQuery } from './Store';
import type {
  QueryDescription,
  QueryOptions,
  RequestOptions,
  TransporterConfig,
  TypedDocumentNode,
} from './types';

type OptimisticUpdater = NonNullable<RequestOptions['optimisticUpdater']>;

export type OptimisticUpdate = { updater: OptimisticUpdater; data: DataSet };

export default class Transporter {
  request: TransporterConfig['request'];

  rootStore: Store;

  formatError: TransporterConfig['formatError'];

  formatContainerError: TransporterConfig['formatContainerError'];

  cache: Record<string, any>;

  ssr: NonNullable<TransporterConfig['ssr']>;

  onSkip: TransporterConfig['onSkip'];

  // Requests that have loaded and are in use. Their data is updated by other
  // requests and mutations. There can be several requests with the same key.
  queries: Set<QueryRequest>;

  // Requests started by run() that no store has taken over yet, by request key
  // (see getRequestKey()).
  preloaded: Map<string, QueryRequest>;

  // Optimistic updates of the mutations that are running, in the order in which
  // they have started.
  optimisticUpdates: OptimisticUpdate[] = [];

  // Keys of the queries that have not run on the server (see ssr option).
  skippedKeys = new Set<string>();

  constructor({
    request,
    formatError,
    formatContainerError,
    cache = {},
    ssr = false,
    onSkip,
  }: TransporterConfig) {
    this.request = request;

    this.rootStore = this.createStore(null);
    this.formatError = formatError;
    this.formatContainerError = formatContainerError;
    this.cache = cache;
    this.ssr = ssr;
    this.onSkip = onSkip;

    this.queries = new Set();
    this.preloaded = new Map();
  }

  // Whether a query runs on the server: ssr is a boolean for all queries or a
  // function that decides per query.
  runsOnServer = (ast: TypedDocumentNode) => {
    return typeof this.ssr === 'function' ? this.ssr(ast) : this.ssr;
  };

  query = (ast: TypedDocumentNode, options?: QueryOptions) => {
    return new QueryRequest(this, ast, options);
  };

  // Starts the requests of query descriptions (see preload()) before they are
  // read, e.g. in a route loader. Data that has already been loaded and
  // requests that are already running are reused. The promise resolves when
  // all requests that run have finished (errors are thrown on read).
  run = (descriptions: QueryDescription[]): Promise<void> => {
    const promises = descriptions.map(({ query, variables }) => {
      const name = getQueryName(query);
      const key = getRequestKey(name, variables);

      let request = this.preloaded.get(key);

      if (!request || request.isAborted() || request.ast !== query) {
        // Release a request that has been replaced.
        if (request) {
          request.unmount();
        }

        // Data that has already been loaded is not loaded again: the request
        // starts with a copy of it.
        const loaded = this.findLoaded(query, key);

        request = new QueryRequest(
          this,
          query,
          { name, variables },
          true,
          loaded ? loaded.cache!.data.extract() : null,
        );
        this.preloaded.set(key, request);
      }

      // A query that does not run on the server never resolves there.
      if ((isServer && request.skipped) || !request.resource.promise) {
        return null;
      }

      return request.resource.promise.catch(() => {});
    });

    return Promise.all(promises).then(() => undefined);
  };

  // Finds a request that has loaded the data of a query. Data with optimistic
  // updates is not used, because they are not part of a copy of the data.
  findLoaded = (ast: TypedDocumentNode, key: string) => {
    return Array.from(this.queries).find(
      (query) =>
        query.key === key &&
        query.ast === ast &&
        !query.isAborted() &&
        !query.cache!.updates.some((update) => update.optimistic),
    );
  };

  createStoreQuery: ExecuteQuery = (ast, options) => {
    const key = getRequestKey(options.name, options.variables);

    // Take over a request started by run().
    const preloaded = this.preloaded.get(key);

    if (preloaded && !preloaded.isAborted() && preloaded.ast === ast) {
      this.preloaded.delete(key);

      return preloaded;
    }

    // It might happen that a rerender occurs while initializing. In this case
    // we do not want to create a new query request and return the already
    // existing query request.
    const query = Array.from(this.queries).find(
      (q) => q.key === key && q.ast === ast && !q.mounted && !q.isAborted(),
    );

    if (query) {
      return query;
    }

    return new QueryRequest(this, ast, options, true);
  };

  createStore = (parentStore: Store | null, syncMode?: boolean) => {
    return new Store(parentStore, this.createStoreQuery, syncMode);
  };

  mutate = (ast: TypedDocumentNode, options?: RequestOptions) => {
    return new MutationRequest(this, ast, options);
  };

  // Throws the first error after all stores have been updated.
  refresh = (errors: unknown[] = []) => {
    this.rootStore.refresh(errors);

    if (errors.length > 0) {
      throw errors[0];
    }
  };

  // Adds an update to all queries. A query that cannot be updated, e.g. because
  // it still uses a deleted entity, does not prevent the update of the others.
  addUpdate = (data: DataSet, optimistic?: boolean) => {
    const errors: unknown[] = [];

    this.queries.forEach((query) => {
      try {
        query.cache!.addUpdate(data, optimistic);
      } catch (err) {
        errors.push(err);
      }
    });

    if (errors.length > 0) {
      throw errors[0];
    }
  };

  // Shows the optimistic update of a mutation until it is settled.
  addOptimisticUpdate = (updater: OptimisticUpdater): OptimisticUpdate => {
    const update = {
      updater,
      data: applyUpdater(this, updater, new DataSet()),
    };

    this.optimisticUpdates.push(update);

    try {
      this.addUpdate(update.data, true);
      this.refresh();
    } catch (err) {
      // The mutation does not run, so nothing else would undo the update.
      this.settle(update);

      throw err;
    }

    return update;
  };

  // Ends the optimistic update of a mutation and applies its result, if there
  // is one. The result is applied without any optimistic updates, so that it is
  // only based on confirmed data. The optimistic updaters of the mutations that
  // are still running run again after that, based on the new data.
  settle = (settled: OptimisticUpdate | null, applyResult?: () => void) => {
    const errors: unknown[] = [];

    const attempt = (callback: () => void) => {
      try {
        callback();
      } catch (err) {
        errors.push(err);
      }
    };

    this.optimisticUpdates.forEach(({ data }) => {
      this.queries.forEach((query) => {
        query.cache!.removeUpdate(data);
      });
    });

    this.optimisticUpdates = this.optimisticUpdates.filter(
      (update) => update !== settled,
    );

    if (applyResult) {
      attempt(applyResult);
    }

    this.optimisticUpdates.forEach((update) => {
      attempt(() => {
        update.data = applyUpdater(this, update.updater, new DataSet());
        this.addUpdate(update.data, true);
      });
    });

    this.refresh(errors);
  };

  reset = () => {
    this.rootStore.reset();
    this.queries = new Set();
    this.preloaded = new Map();
    this.optimisticUpdates = [];
  };

  // Extracts the loaded data by request key, to pass it as cache to the
  // client (hydration). Queries that have not run on the server are null, so
  // that the client renders them as the server did during hydration.
  extract = () => {
    const data: Record<string, any> = {};

    this.skippedKeys.forEach((key) => {
      data[key] = null;
    });

    this.queries.forEach((query) => {
      data[query.key!] = query.cache!.data.extract();
    });

    return data;
  };
}
