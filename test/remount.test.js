/* eslint-env jest */
import gql from 'graphql-tag';
import Transporter from '../src/Transporter';
import preload from '../src/preload';

// React cleans up the effects of a container and sets them up again without
// unmounting it, in StrictMode and when an <Activity> is hidden and shown. The
// store of the container must keep working after that.

const POST_QUERY = gql`
  query PostQuery {
    post {
      id
      title
    }
  }
`;

const RESPONSE = {
  data: {
    roots: { post: { __ref: ['Post', '1'] } },
    entities: { Post: { 1: { id: '1', title: 'Hello' } } },
  },
};

const POST = { post: { __typename: 'Post', id: '1', title: 'Hello' } };

const flush = () =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

const setup = () => {
  let resolve;
  let reject;

  const client = new Transporter({
    ssr: true,
    request: () =>
      new Promise((res, rej) => {
        resolve = res;
        reject = rej;
      }),
  });

  const store = client.createStore(client.rootStore);
  store.register(preload(POST_QUERY));

  return {
    client,
    store,
    request: store.requests.get('PostQuery'),
    resolve: (value) => resolve(value),
    reject: (error) => reject(error),
  };
};

describe('remounting a container store', () => {
  it('keeps a request that is still loading', async () => {
    const { client, store, request, resolve } = setup();

    store.mount();
    store.unmount();
    store.mount();

    resolve(RESPONSE);
    await flush();

    expect(request.isAborted()).toBe(false);
    expect(client.queries.has(request)).toBe(true);
    expect(store.select('PostQuery')).toEqual(POST);
  });

  it('keeps a request that has already loaded', async () => {
    const { client, store, request, resolve } = setup();

    store.mount();
    resolve(RESPONSE);
    await flush();

    store.unmount();
    store.mount();

    expect(request.isAborted()).toBe(false);
    expect(client.queries.has(request)).toBe(true);
    expect(store.select('PostQuery')).toEqual(POST);
  });

  it('uses a response that arrived while the store was unmounted', async () => {
    const { client, store, request, resolve } = setup();

    store.mount();
    store.unmount();

    resolve(RESPONSE);
    await flush();

    expect(client.queries.has(request)).toBe(false);

    store.mount();

    expect(request.isAborted()).toBe(false);
    expect(client.queries.has(request)).toBe(true);
    expect(store.select('PostQuery')).toEqual(POST);
  });

  it('keeps a failed request aborted', async () => {
    const { store, request, reject } = setup();

    store.mount();
    reject(new Error('Network error'));
    await flush();

    store.unmount();
    store.mount();

    expect(request.isAborted()).toBe(true);
    expect(() => store.select('PostQuery')).toThrow('Network error');
  });

  it('aborts and releases the request of an unmounted store', async () => {
    const { client, store, request, resolve } = setup();

    store.mount();
    resolve(RESPONSE);
    await flush();

    store.unmount();

    expect(request.isAborted()).toBe(true);
    expect(client.queries.has(request)).toBe(false);
  });

  it('does not revive a request that the store has replaced', async () => {
    const { client, store, request, resolve } = setup();

    store.mount();
    resolve(RESPONSE);
    await flush();

    store.reset();
    store.unmount();
    store.mount();

    expect(request.isAborted()).toBe(true);
    expect(client.queries.has(request)).toBe(false);
  });
});
