import QuerySkippedError from '../errors/QuerySkippedError';

// Resource of a query that does not run on the server.
class ProxyResource {
  promise;

  queryName;

  constructor(queryName) {
    this.queryName = queryName;
    this.promise = new Promise(() => {});
  }

  read = () => {
    throw new QuerySkippedError(this.queryName);
  };
}

export default ProxyResource;
