import gql from 'graphql-tag';
import Transporter from '../src/Transporter';
import preload from '../src/preload';
import QuerySkippedError from '../src/errors/QuerySkippedError';

// Jest runs without window, so the tests run as on the server.

const PUBLIC_QUERY = gql`
  query PublicQuery {
    post {
      id
      title
    }
  }
`;

const VIEWER_QUERY = gql`
  query ViewerQuery {
    viewer {
      id
      name
    }
  }
`;

const RESPONSE = {
  data: {
    roots: { post: { __ref: ['Post', '1'] } },
    entities: { Post: { 1: { id: '1', title: 'Hello' } } },
  },
};

const createClient = () => {
  const request = jest.fn(() => Promise.resolve(RESPONSE));

  const client = new Transporter({
    request,
    ssr: (ast) => ast === PUBLIC_QUERY,
  });

  return { client, request };
};

describe('queries that do not run on the server', () => {
  it('are read as skipped', async () => {
    const { client, request } = createClient();

    // The promise of run() does not wait for skipped queries.
    await client.run([preload(PUBLIC_QUERY), preload(VIEWER_QUERY)]);

    expect(request).toHaveBeenCalledTimes(1);

    const store = client.createStore(client.rootStore);

    expect(() => store.read(preload(VIEWER_QUERY))).toThrow(QuerySkippedError);
    expect(() => store.waitForAll()).not.toThrow();
  });

  it('are extracted as null', async () => {
    const { client } = createClient();

    await client.run([preload(PUBLIC_QUERY), preload(VIEWER_QUERY)]);

    const store = client.createStore(client.rootStore);
    store.read(preload(PUBLIC_QUERY));

    const data = client.extract();

    expect(data.ViewerQuery).toBeNull();
    expect(data.PublicQuery).toBeTruthy();
  });
});
