// Thrown on the server when a query is read that does not run there (see the
// ssr option of the Transporter). The container renders its loading component
// instead, and the query is loaded on the client. The client throws it too
// while the query is loading during hydration, so that it renders the same.
class QuerySkippedError extends Error {
  queryName: string;

  constructor(queryName: string) {
    super(`Query "${queryName}" does not run on the server.`);

    this.queryName = queryName;
    this.name = 'QuerySkippedError';
  }
}

export default QuerySkippedError;
