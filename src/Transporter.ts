import QueryRequest from './network/QueryRequest';
import MutationRequest from './network/MutationRequest';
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

  refresh = () => {
    this.rootStore.refresh();
  };

  reset = () => {
    this.rootStore.reset();
    this.queries = new Set();
    this.preloaded = new Map();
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
