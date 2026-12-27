# react-transporter

:truck: React.js GraphQL client

## Containers

### Loading and error components

```js
const BlogContainer = createContainer({
  component: Blog,
  data(store, props) {
    const { blog } = store.load(BLOG_QUERY, {
      variables: { slug: props.slug },
    });

    return { blog };
  },
  loading: BlogPlaceholder,
  error: BlogError,
});
```

- `loading` renders while the container suspends, and on the server for
  queries that don't run there (`QuerySkippedError`). It gets the props of the
  container.
- `error` renders when the container throws, unless `throwOnError` is set. It
  gets the props of the container plus `error` and `reset`. `reset` retries the
  container; on the server it does nothing.
- `error` and `reset` override container props with the same name.
- A component that only uses the container props can serve as both, e.g. to
  show a guest version while loading and on errors.

## TypeScript

The package includes types. Use a `TypedDocumentNode`, e.g. from
[GraphQL Code Generator](https://the-guild.dev/graphql/codegen), to get typed
data. Plain `gql` documents work, too, but their data is not typed.

Register the types of your schema to also get typed entities in updaters, typed
`ref()` calls and typed data for `store.select()`. All keys are optional:

```ts
import 'react-transporter';

declare module 'react-transporter' {
  interface Register {
    entity: User | Post; // union of all types with __typename and id
    query: Query; // root query type
    mutation: Mutation; // root mutation type
    loadedQueries: { UserQuery: { user: User } }; // data by query name
    id: string; // type of entity ids
    date: string; // type of serialized dates, can be set with a Date
  }
}
```
