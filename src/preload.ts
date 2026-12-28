import type {
  DocumentData,
  QueryDescription,
  QueryRequestData,
  TypedDocumentNode,
  Variables,
} from './types';

// Describes a query to load, e.g. in a route loader. It does not start a
// request: the description is passed to transporter.run() to start it and to
// store.read() to read its data.
export default function preload<Data extends DocumentData = QueryRequestData>(
  query: TypedDocumentNode<Data>,
  variables?: Variables,
): QueryDescription<Data> {
  return { query, variables };
}
