import gql from 'graphql-tag';
import Transporter from '../src/Transporter';
import DataSet from '../src/network/DataSet';
import getRequestKey from '../src/getRequestKey';
import key from '../src/key';
import preload from '../src/preload';
import QuerySkippedError from '../src/errors/QuerySkippedError';

// Run as on the client.
jest.mock('../src/constants', () => ({
  ...jest.requireActual('../src/constants'),
  isServer: false,
}));

const POST_QUERY = gql`
  query PostQuery($id: ID!) {
    post(id: $id) {
      id
      title
    }
  }
`;

const FEED_QUERY = gql`
  query FeedQuery {
    posts {
      id
      title
    }
  }
`;

const postData = (id, title = `Post ${id}`) => ({
  roots: { [key('post', { id })]: { __ref: ['Post', id] } },
  entities: { Post: { [id]: { id, title } } },
});

const feedData = (posts) => ({
  roots: { posts: posts.map(({ id }) => ({ __ref: ['Post', id] })) },
  entities: {
    Post: Object.fromEntries(posts.map((post) => [post.id, post])),
  },
});

const post = (id, title = `Post ${id}`) => ({
  __typename: 'Post',
  id,
  title,
});

const flush = () =>
  new Promise((resolve) => {
    setImmediate(resolve);
  });

// The server answers a post query with the post of the variables.
const createClient = (options = {}) => {
  const request = jest.fn((body, variables) =>
    Promise.resolve({ data: postData(variables.id) }),
  );

  const client = new Transporter({ request, ...options });

  return { client, request };
};

const createStore = (client, ast, options = {}) => {
  const store = client.createStore(client.rootStore);
  const name = store.addRequest(ast, options);

  return { store, request: store.requests.get(name) };
};

describe('getRequestKey', () => {
  it('is the name for a query without variables', () => {
    expect(getRequestKey('PostQuery')).toBe('PostQuery');
    expect(getRequestKey('PostQuery', {})).toBe('PostQuery');
  });

  it('does not depend on the order of variables', () => {
    expect(getRequestKey('Q', { a: 1, b: { c: 2, d: 3 } })).toBe(
      getRequestKey('Q', { b: { d: 3, c: 2 }, a: 1 }),
    );
  });

  it('tells apart other variables, null and missing variables', () => {
    const keys = [
      getRequestKey('Q', { id: '1' }),
      getRequestKey('Q', { id: '2' }),
      getRequestKey('Q', { id: null }),
      getRequestKey('Q', {}),
    ];

    expect(new Set(keys).size).toBe(4);
  });

  it('ignores undefined variables, which are not sent', () => {
    expect(getRequestKey('Q', { id: '1', a: undefined })).toBe(
      getRequestKey('Q', { id: '1' }),
    );
  });
});

describe('queries with the same name', () => {
  it('keeps requests with other variables apart', async () => {
    const { client } = createClient();

    const a = createStore(client, POST_QUERY, { variables: { id: '1' } });
    const b = createStore(client, POST_QUERY, { variables: { id: '2' } });
    a.store.mount();
    b.store.mount();
    await flush();

    expect(client.queries).toEqual(new Set([a.request, b.request]));
    expect(Object.keys(client.extract())).toEqual([
      'PostQuery({"id":"1"})',
      'PostQuery({"id":"2"})',
    ]);

    // Unmounting one container releases only its own request.
    a.store.unmount();

    expect(client.queries).toEqual(new Set([b.request]));
    expect(b.store.select('PostQuery')).toEqual({ post: post('2') });
  });

  it('keeps requests with the same variables apart', async () => {
    const { client } = createClient();

    const a = createStore(client, POST_QUERY, { variables: { id: '1' } });
    a.store.mount();
    await flush();

    const b = createStore(client, POST_QUERY, { variables: { id: '1' } });
    b.store.mount();
    await flush();

    expect(b.request).not.toBe(a.request);

    a.store.unmount();

    expect(client.queries).toEqual(new Set([b.request]));
  });

  it('hydrates only the query with the same variables', async () => {
    const { client, request } = createClient({
      cache: { [getRequestKey('PostQuery', { id: '1' })]: postData('1') },
    });

    const a = createStore(client, POST_QUERY, { variables: { id: '2' } });
    const b = createStore(client, POST_QUERY, { variables: { id: '1' } });

    // Only the query that has not been hydrated is requested.
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][1]).toEqual({ id: '2' });
    expect(b.store.select('PostQuery')).toEqual({ post: post('1') });

    await flush();
    expect(a.store.select('PostQuery')).toEqual({ post: post('2') });
  });

  it('keeps a request that containers share until all have unmounted', async () => {
    const { client, request } = createClient({
      cache: { [getRequestKey('PostQuery', { id: '1' })]: postData('1') },
    });

    // Both containers render before either mounts, so the second one takes
    // over the hydrated request of the first one.
    const a = createStore(client, POST_QUERY, { variables: { id: '1' } });
    const b = createStore(client, POST_QUERY, { variables: { id: '1' } });

    expect(b.request).toBe(a.request);

    a.store.mount();
    b.store.mount();
    a.store.unmount();

    expect(b.request.isAborted()).toBe(false);
    expect(client.queries.has(b.request)).toBe(true);

    // The request of the other container still gets updates, e.g. from
    // another query that loads the same post.
    request.mockImplementationOnce(() => {
      const data = postData('2');
      data.entities.Post[1] = { id: '1', title: 'Updated' };

      return Promise.resolve({ data });
    });
    createStore(client, POST_QUERY, { variables: { id: '2' } });
    await flush();

    expect(b.store.select('PostQuery')).toEqual({
      post: post('1', 'Updated'),
    });

    b.store.unmount();

    expect(b.request.isAborted()).toBe(true);
    expect(client.queries.has(b.request)).toBe(false);
  });

  it('treats variables in another order as the same request', async () => {
    const { client, request } = createClient();

    const { store } = createStore(client, POST_QUERY, {
      variables: { id: '1', locale: 'en' },
    });
    store.addRequest(POST_QUERY, { variables: { locale: 'en', id: '1' } });

    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe('refetchInterval', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  // The server answers the feed query with the next response, or with the last
  // one when there are no more.
  const createFeedClient = (responses) => {
    const queue = [...responses];

    const request = jest.fn(() => {
      const next = queue.length > 1 ? queue.shift() : queue[0];

      return next instanceof Error
        ? Promise.reject(next)
        : Promise.resolve({ data: next });
    });

    return { client: new Transporter({ request }), request };
  };

  it('refetches only while the request is mounted', async () => {
    const { client, request } = createClient();

    const { store } = createStore(client, POST_QUERY, {
      variables: { id: '1' },
      refetchInterval: 1000,
    });
    await jest.advanceTimersByTimeAsync(3000);

    expect(request).toHaveBeenCalledTimes(1);

    store.mount();
    await jest.advanceTimersByTimeAsync(2000);

    expect(request).toHaveBeenCalledTimes(3);

    store.unmount();
    await jest.advanceTimersByTimeAsync(3000);

    expect(request).toHaveBeenCalledTimes(3);
  });

  it('updates roots and adds new entities in the background', async () => {
    const first = { id: '1', title: 'First' };
    const second = { id: '2', title: 'Second' };

    const { client } = createFeedClient([
      feedData([first]),
      feedData([second, { ...first, title: 'First (edited)' }]),
    ]);

    const { store } = createStore(client, FEED_QUERY, {
      refetchInterval: 1000,
      refetchIntervalInBackground: true,
    });
    store.mount();
    await jest.advanceTimersByTimeAsync(0);

    expect(store.select('FeedQuery')).toEqual({
      posts: [post('1', 'First')],
    });

    await jest.advanceTimersByTimeAsync(1000);

    expect(store.select('FeedQuery')).toEqual({
      posts: [post('2', 'Second'), post('1', 'First (edited)')],
    });
  });

  it('keeps the data when a refetch in the background fails', async () => {
    const { client, request } = createFeedClient([
      feedData([{ id: '1', title: 'First' }]),
      new Error('Network error'),
      feedData([{ id: '1', title: 'Updated' }]),
    ]);

    const { store, request: query } = createStore(client, FEED_QUERY, {
      refetchInterval: 1000,
      refetchIntervalInBackground: true,
    });
    store.mount();
    await jest.advanceTimersByTimeAsync(1000);

    expect(request).toHaveBeenCalledTimes(2);
    expect(query.isAborted()).toBe(false);
    expect(store.select('FeedQuery')).toEqual({
      posts: [post('1', 'First')],
    });

    await jest.advanceTimersByTimeAsync(1000);

    expect(store.select('FeedQuery')).toEqual({
      posts: [post('1', 'Updated')],
    });
  });

  it('stops refetching when a refetch fails', async () => {
    const { client, request } = createFeedClient([
      feedData([{ id: '1', title: 'First' }]),
      new Error('Network error'),
      feedData([{ id: '1', title: 'Updated' }]),
    ]);

    const { store, request: query } = createStore(client, FEED_QUERY, {
      refetchInterval: 1000,
    });
    store.mount();
    await jest.advanceTimersByTimeAsync(1000);

    expect(query.isAborted()).toBe(true);
    expect(client.queries.has(query)).toBe(false);
    expect(() => store.select('FeedQuery')).toThrow('Network error');

    await jest.advanceTimersByTimeAsync(3000);

    expect(request).toHaveBeenCalledTimes(2);
  });

  it('does not refetch while a request is running', async () => {
    const { client, request } = createFeedClient([
      feedData([{ id: '1', title: 'First' }]),
    ]);

    const { store } = createStore(client, FEED_QUERY, {
      refetchInterval: 1000,
      refetchIntervalInBackground: true,
    });
    store.mount();
    await jest.advanceTimersByTimeAsync(0);

    request.mockImplementation(() => new Promise(() => {}));
    await jest.advanceTimersByTimeAsync(5000);

    expect(request).toHaveBeenCalledTimes(2);
  });
});

describe('run()', () => {
  it('reuses data that has already been loaded', async () => {
    const { client, request } = createClient();

    const a = createStore(client, POST_QUERY, { variables: { id: '1' } });
    a.store.mount();
    await flush();

    await client.run([preload(POST_QUERY, { id: '1' })]);

    expect(request).toHaveBeenCalledTimes(1);

    // The read does not suspend, the data is already there.
    const b = client.createStore(client.rootStore);

    expect(b.read(preload(POST_QUERY, { id: '1' }))).toEqual({
      post: post('1'),
    });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('loads data with optimistic updates again', async () => {
    const { client, request } = createClient();

    const a = createStore(client, POST_QUERY, { variables: { id: '1' } });
    a.store.mount();
    await flush();

    a.request.cache.addUpdate(
      new DataSet({ entities: { Post: { 1: { title: 'Optimistic' } } } }),
      true,
    );

    await client.run([preload(POST_QUERY, { id: '1' })]);

    expect(request).toHaveBeenCalledTimes(2);
  });

  it('preloads queries with the same name but other variables', async () => {
    const { client, request } = createClient();

    await client.run([
      preload(POST_QUERY, { id: '1' }),
      preload(POST_QUERY, { id: '2' }),
    ]);

    expect(request).toHaveBeenCalledTimes(2);

    const store = client.createStore(client.rootStore);

    expect(store.read(preload(POST_QUERY, { id: '2' }))).toEqual({
      post: post('2'),
    });
    expect(request).toHaveBeenCalledTimes(2);
  });
});

describe('queries that the server has skipped', () => {
  const skippedCache = () => ({
    cache: { [getRequestKey('PostQuery', { id: '1' })]: null },
  });

  it('renders them as skipped until they have loaded', async () => {
    const { client, request } = createClient(skippedCache());

    const parent = createStore(client, POST_QUERY, {
      variables: { id: '1' },
    });
    const child = client.createStore(parent.store);
    const listener = jest.fn();
    child.subscribe(listener);

    // The request runs, but it is read as on the server.
    expect(request).toHaveBeenCalledTimes(1);
    expect(() => child.select('PostQuery')).toThrow(QuerySkippedError);
    expect(() => child.waitForAll()).not.toThrow();

    parent.store.mount();
    child.mount();
    await flush();

    // The store that could not select it updates.
    expect(listener).toHaveBeenCalled();
    expect(child.select('PostQuery')).toEqual({ post: post('1') });
  });

  it('updates a store that mounts after they have loaded', async () => {
    const { client } = createClient(skippedCache());

    const parent = createStore(client, POST_QUERY, {
      variables: { id: '1' },
    });
    const child = client.createStore(parent.store);
    const listener = jest.fn();
    child.subscribe(listener);

    expect(() => child.select('PostQuery')).toThrow(QuerySkippedError);

    await flush();
    expect(listener).not.toHaveBeenCalled();

    parent.store.mount();
    child.mount();

    expect(listener).toHaveBeenCalled();
    expect(child.select('PostQuery')).toEqual({ post: post('1') });
  });

  it('renders the error of a request that fails', async () => {
    const { client, request } = createClient(skippedCache());
    request.mockImplementationOnce(() => Promise.reject(new Error('Failed')));

    const parent = createStore(client, POST_QUERY, {
      variables: { id: '1' },
    });
    const child = client.createStore(parent.store);
    const listener = jest.fn();
    child.subscribe(listener);

    expect(() => child.select('PostQuery')).toThrow(QuerySkippedError);

    parent.store.mount();
    child.mount();
    await flush();

    expect(listener).toHaveBeenCalled();
    expect(() => child.select('PostQuery')).toThrow('Failed');
  });

  it('runs requests that start after they have loaded as usual', async () => {
    const { client } = createClient(skippedCache());

    const a = createStore(client, POST_QUERY, { variables: { id: '1' } });
    a.store.mount();
    await flush();

    a.store.unmount();

    const b = createStore(client, POST_QUERY, { variables: { id: '1' } });

    expect(b.request.skipped).toBe(false);
  });
});
