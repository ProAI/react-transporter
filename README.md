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
