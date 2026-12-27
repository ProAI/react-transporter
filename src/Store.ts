import GraphDataSet from './network/GraphDataSet';
import getQueryName from './getQueryName';
import { TYPENAME, ID } from './constants';
import QuerySkippedError from './errors/QuerySkippedError';
import type QueryRequest from './network/QueryRequest';
import type { Id } from './network/types';
import type { QueryOptions, StoreNode, TypedDocumentNode } from './types';

export type ExecuteQuery = (
  ast: TypedDocumentNode,
  options: QueryOptions & { name: string },
) => QueryRequest;

export default class Store implements StoreNode {
  parentStore: Store | null;

  executeQuery: ExecuteQuery;

  syncMode: boolean | undefined;

  children: Store[] = [];

  requests: Map<string, QueryRequest>;

  graphDataByRequest: Map<QueryRequest, GraphDataSet>;

  // Requests that the store could not select, because the server has skipped
  // them. The store updates when they have loaded.
  skippedRequests = new Set<QueryRequest>();

  listeners: (() => void)[] = [];

  marker = {};

  mounted = false;

  constructor(
    parentStore: Store | null,
    executeQuery: ExecuteQuery,
    syncMode?: boolean,
  ) {
    this.parentStore = parentStore;
    this.executeQuery = executeQuery;
    this.syncMode = syncMode;

    this.requests = new Map();
    this.graphDataByRequest = new Map();
  }

  // Internal: adds the request of a query to the store (or keeps the existing
  // one) and returns its name. Takes over the request if transporter.run() has
  // already started it.
  addRequest = (ast: TypedDocumentNode, options: QueryOptions = {}) => {
    const name = getQueryName(ast, options);

    let request = this.requests.get(name);

    // Invalidate request if variables have changed
    if (request && !request.isEqual(ast, options.variables)) {
      this.requests.delete(name);
      this.graphDataByRequest.delete(request);

      request.unmount(this);
      request = undefined;
    }

    // Create request if no request was found
    if (!request) {
      request = this.executeQuery(ast, { ...options, name });
      this.requests.set(name, request);

      // A store that is already mounted mounts its new requests directly,
      // e.g. if variables have changed.
      if (this.mounted) {
        request.mount(this);
      }
    }

    return name;
  };

  load: StoreNode['load'] = (ast, options) => {
    if (this.syncMode) {
      throw new Error('load() cannot be called in sync mode.');
    }

    const name = this.addRequest(ast, options);
    return this.selectQuery(name);
  };

  // Adds a query description (see preload()) to the store without waiting for
  // it, so that child stores can select it. Takes over the request if
  // transporter.run() has already started it. Can be called in sync mode.
  register: StoreNode['register'] = ({ query, variables }) => {
    this.addRequest(query, { variables });
  };

  // Reads a query description (see preload()). Takes over the request if
  // transporter.run() has already started it.
  read: StoreNode['read'] = ({ query, variables }) =>
    this.load(query, { variables });

  getRequest = (name: string): QueryRequest => {
    let request = this.requests.get(name);

    if (!request) {
      if (!this.parentStore) {
        throw new Error(`Query "${name}" was not found.`);
      }

      request = this.parentStore.getRequest(name);
    }

    return request;
  };

  select: StoreNode['select'] = (name) => this.selectQuery(name as string);

  selectQuery = (name: string): any => {
    if (this.syncMode) {
      throw new Error('select() cannot be called in sync mode.');
    }

    const request = this.getRequest(name);

    // Check if request has loaded
    try {
      request.read();
    } catch (err) {
      if (err instanceof QuerySkippedError) {
        this.skippedRequests.add(request);
      }

      throw err;
    }

    const queryData = request.cache!.graphData.getQuery();

    if (!this.graphDataByRequest.has(request)) {
      this.graphDataByRequest.set(request, new GraphDataSet());
    }

    // Cache selector
    const graphData = this.graphDataByRequest.get(request)!;
    graphData.setQuery(queryData);

    return queryData;
  };

  waitForAll = () => {
    this.requests.forEach((request) => {
      // Queries that do not run on the server are never loaded there.
      if (!request.skipped) {
        request.read();
      }
    });

    if (this.parentStore) {
      this.parentStore.waitForAll();
    }
  };

  getFragmentRequest = (name: string, type: string, id: Id): QueryRequest => {
    let request = Array.from(this.requests.values()).find(({ cache }) =>
      cache?.graphData.getFragment(name, type, id),
    );

    if (!request) {
      if (!this.parentStore) {
        throw new Error(
          `Fragment "${name}" (entry: [${type}, ${id}]) was not found.`,
        );
      }

      request = this.parentStore.getFragmentRequest(name, type, id);
    }

    return request;
  };

  selectFragment: StoreNode['selectFragment'] = (name, entity) => {
    if (this.syncMode) {
      throw new Error('selectFragment() cannot be called in sync mode.');
    }

    const { [TYPENAME]: type, [ID]: id } = entity;

    const request = this.getFragmentRequest(name, type, id);

    // Check if request has loaded
    request.read();

    const fragmentData = request.cache!.graphData.getFragment(name, type, id);

    if (!this.graphDataByRequest.has(request)) {
      this.graphDataByRequest.set(request, new GraphDataSet());
    }

    // Cache selector
    const graphData = this.graphDataByRequest.get(request)!;
    graphData.setFragment(name, type, id, fragmentData);

    return fragmentData;
  };

  addChild = (child: Store) => {
    this.children = [...this.children, child];
  };

  removeChild = (child: Store) => {
    this.children = this.children.filter((c) => c !== child);
  };

  subscribe = (listener: () => void) => {
    this.listeners = [...this.listeners, listener];

    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  };

  getSnapshot = () => this.marker;

  // Collects the errors of requests that cannot be updated, so that the other
  // requests and stores are still updated.
  refresh = (errors: unknown[]) => {
    this.requests.forEach((request) => {
      try {
        request.sync();
      } catch (err) {
        errors.push(err);
      }
    });

    // Traverse tree to update all child stores.
    this.children.forEach((child) => {
      child.refresh(errors);
    });

    this.updateSkipped();

    // Check if a selector has been updated. If so, the store node should
    // update and the listeneres should be called.
    this.graphDataByRequest.forEach((graphData, request) => {
      if (!request.cache) {
        this.graphDataByRequest.delete(request);
      }
      if (!request.cache || graphData.update(request.cache.graphData)) {
        this.update();
      }
    });
  };

  resetAborted = (root = true) => {
    // Unmount requests that failed.
    this.requests.forEach((request, name) => {
      if (request.isAborted()) {
        this.requests.delete(name);
        this.graphDataByRequest.delete(request);

        request.unmount(this);
      }
    });

    this.children.forEach((child) => {
      child.resetAborted(false);
    });

    if (root) {
      this.update();
    }
  };

  reset = (root = true) => {
    // Unmount requests.
    this.requests.forEach((request) => {
      request.unmount(this);
    });

    this.requests = new Map();
    this.graphDataByRequest = new Map();
    this.skippedRequests = new Set();

    this.children.forEach((child) => {
      child.reset(false);
    });

    if (root) {
      this.update();
    }
  };

  // Updates if a request that the server has skipped has loaded.
  updateSkipped = () => {
    this.skippedRequests.forEach((request) => {
      if (!request.skipped) {
        this.skippedRequests.delete(request);
        this.update();
      }
    });
  };

  update = () => {
    this.marker = {};

    this.listeners.forEach((listener) => {
      listener();
    });
  };

  mount = () => {
    this.mounted = true;

    // Add store to parent after mounting, so that not multiple unmounted
    // stores for the same node can be added.
    this.parentStore!.addChild(this);

    // Mount requests.
    this.requests.forEach((request) => {
      request.mount(this);
    });

    // A request that the server has skipped can load before the store mounts,
    // when no refresh reaches the store yet.
    this.updateSkipped();
  };

  unmount = () => {
    this.mounted = false;

    // Remove network from parent store network children.
    this.parentStore!.removeChild(this);

    // Unmount requests.
    this.requests.forEach((request) => {
      request.unmount(this);
    });
  };
}
