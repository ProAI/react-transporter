import QueryRequest from './network/QueryRequest';
import MutationRequest from './network/MutationRequest';
import Store from './Store';
import getQueryName from './getQueryName';

/* eslint-disable arrow-body-style */
export default class Transporter {
  request;

  rootStore;

  formatError;

  formatContainerError;

  cache;

  ssr;

  onSkip;

  queries;

  // Requests started by run() that no store has taken over yet, by name.
  preloaded;

  constructor({
    request,
    formatError,
    formatContainerError,
    cache = {},
    ssr = false,
    onSkip,
  }) {
    this.request = request;

    this.rootStore = this.createStore(null);
    this.formatError = formatError;
    this.formatContainerError = formatContainerError;
    this.cache = cache;
    this.ssr = ssr;
    this.onSkip = onSkip;

    this.queries = new Map();
    this.preloaded = new Map();
  }

  // Whether a query runs on the server: ssr is a boolean for all queries or a
  // function that decides per query.
  runsOnServer = (ast) => {
    return typeof this.ssr === 'function' ? this.ssr(ast) : this.ssr;
  };

  query = (ast, options) => {
    return new QueryRequest(this, ast, options);
  };

  // Starts the requests of query descriptions (see preload()) before they are
  // read, e.g. in a route loader. Data that has already been loaded and
  // requests that are already running are reused. The promise resolves when
  // all requests that run have finished (errors are thrown on read).
  run = (descriptions) => {
    const promises = descriptions.map(({ query, variables }) => {
      const name = getQueryName(query);

      const loaded = this.queries.get(name);

      if (loaded && !loaded.isAborted() && loaded.isEqual(query, variables)) {
        return null;
      }

      let request = this.preloaded.get(name);

      if (
        !request ||
        request.isAborted() ||
        !request.isEqual(query, variables)
      ) {
        request = new QueryRequest(this, query, { name, variables }, true);
        this.preloaded.set(name, request);
      }

      if (request.skipped || !request.resource.promise) {
        return null;
      }

      return request.resource.promise.catch(() => {});
    });

    return Promise.all(promises).then(() => undefined);
  };

  createStoreQuery = (ast, options) => {
    // Take over a request started by run().
    const preloaded = this.preloaded.get(options.name);

    if (
      preloaded &&
      !preloaded.isAborted() &&
      preloaded.isEqual(ast, options.variables)
    ) {
      this.preloaded.delete(options.name);

      return preloaded;
    }

    const query = this.queries.get(options.name);

    // It might happen that a rerender occurs while initializing. In this case
    // we do not want to create a new query request and return the already
    // existing query request.
    if (query && !query.mounted && query.isEqual(ast, options.variables)) {
      return query;
    }

    return new QueryRequest(this, ast, options, true);
  };

  createStore = (parentStore, syncMode) => {
    return new Store(parentStore, this.createStoreQuery, syncMode);
  };

  mutate = (ast, options) => {
    return new MutationRequest(this, ast, options);
  };

  refresh = () => {
    this.rootStore.refresh();
  };

  reset = () => {
    this.rootStore.reset();
    this.queries = new Map();
    this.preloaded = new Map();
  };

  extract = () => {
    const data = {};

    this.queries.forEach((query, key) => {
      data[key] = query.cache.data.extract();
    });

    return data;
  };
}
/* eslint-enable */
