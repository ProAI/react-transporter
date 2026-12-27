import QuerySkippedError from '../errors/QuerySkippedError';

// Resource of a query that does not run on the server.
class ProxyResource {
  promise: Promise<never>;

  queryName: string;

  constructor(queryName: string) {
    this.queryName = queryName;
    this.promise = new Promise(() => {});
  }

  read = (): never => {
    throw new QuerySkippedError(this.queryName);
  };
}

export default ProxyResource;
