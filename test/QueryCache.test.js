/* eslint-env jest */
import gql from 'graphql-tag';
import DataSet from '../src/network/DataSet';
import QueryCache from '../src/network/QueryCache';

const POST_QUERY = gql`
  query PostQuery {
    post {
      id
      title
      likes
    }
  }
`;

const request = { ast: POST_QUERY, options: { name: 'PostQuery' } };

const createCache = () =>
  new QueryCache(
    request,
    new DataSet({
      roots: { post: { __ref: ['Post', '1'] } },
      entities: { Post: { 1: { id: '1', title: 'Hello', likes: 0 } } },
    }),
  );

const update = (values) => new DataSet({ entities: { Post: { 1: values } } });

const getPost = (cache) => {
  const { __typename, id, ...values } = cache.data.get('Post', '1');

  return values;
};

describe('QueryCache', () => {
  it('builds the query data from the normalized data', () => {
    const cache = createCache();

    expect(cache.graphData.getQuery()).toEqual({
      post: { __typename: 'Post', id: '1', title: 'Hello', likes: 0 },
    });
  });

  it('ignores updates of data that the query does not use', () => {
    const cache = createCache();

    cache.addUpdate(new DataSet({ entities: { User: { 1: { name: 'x' } } } }));

    expect(cache.updates).toHaveLength(0);
    expect(cache.dirty).toBe(false);
  });

  it('removes the last optimistic update', () => {
    const cache = createCache();
    const optimistic = update({ likes: 1 });

    cache.addUpdate(optimistic, true);
    expect(getPost(cache)).toEqual({ title: 'Hello', likes: 1 });

    cache.removeUpdate(optimistic);
    expect(getPost(cache)).toEqual({ title: 'Hello', likes: 0 });
  });

  it('keeps later updates when an optimistic update is removed', () => {
    const cache = createCache();
    const optimistic = update({ likes: 1 });

    cache.addUpdate(optimistic, true);
    cache.addUpdate(update({ title: 'Updated' }));
    cache.addUpdate(update({ title: 'Updated again' }));

    cache.removeUpdate(optimistic);

    expect(getPost(cache)).toEqual({ title: 'Updated again', likes: 0 });
    expect(cache.updates.map((u) => u.cache.get('Post', '1'))).toMatchObject([
      { title: 'Updated', likes: 0 },
      { title: 'Updated again', likes: 0 },
    ]);
  });

  it('commits the remaining updates once no optimistic update is left', () => {
    const cache = createCache();
    const optimistic = update({ likes: 1 });

    cache.addUpdate(optimistic, true);
    cache.addUpdate(update({ title: 'Updated' }));

    // Optimistic updates are pending, so the original data is kept.
    cache.commit();
    expect(cache.updates).toHaveLength(2);

    cache.removeUpdate(optimistic);
    cache.commit();

    expect(cache.updates).toHaveLength(0);
    expect(cache.graphData.getQuery()).toEqual({
      post: { __typename: 'Post', id: '1', title: 'Updated', likes: 0 },
    });
  });
});
