import gql from 'graphql-tag';
import Transporter from '../src/Transporter';
import GraphQLError from '../src/errors/GraphQLError';
import key from '../src/key';

// Run as on the client.
jest.mock('../src/constants', () => ({
  ...jest.requireActual('../src/constants'),
  isServer: false,
}));

const FEED_QUERY = gql`
  query FeedQuery {
    posts {
      id
      title
    }
  }
`;

const FEATURED_QUERY = gql`
  query FeaturedQuery {
    featured {
      id
      title
    }
  }
`;

const OVERVIEW_QUERY = gql`
  query OverviewQuery {
    posts {
      id
      title
    }
    featured {
      id
      title
    }
  }
`;

const SAVE_MUTATION = gql`
  mutation SavePost($title: String) {
    savePost(title: $title) {
      id
      title
    }
  }
`;

const ref = (id) => ({ __ref: ['Post', id] });

const post = (id) => ({ __typename: 'Post', id });

const entities = {
  Post: { 1: { id: '1', title: 'One' }, 2: { id: '2', title: 'Two' } },
};

const RESPONSES = {
  FeedQuery: { roots: { posts: [ref('1'), ref('2')] }, entities },
  FeaturedQuery: { roots: { featured: ref('1') }, entities },
  OverviewQuery: {
    roots: { posts: [ref('1'), ref('2')], featured: ref('1') },
    entities,
  },
};

const saved = (id, values) => ({
  data: {
    roots: { savePost: ref(id) },
    entities: { Post: { [id]: { id, ...values } } },
  },
});

const flush = () =>
  new Promise((resolve) => {
    setImmediate(resolve);
  });

// Loads the queries in a mounted store. Mutations are answered by the test.
const setup = async (...queries) => {
  const mutations = [];

  const request = jest.fn((body, variables, ast) => {
    const { operation, name } = ast.definitions[0];

    if (operation === 'query') {
      return Promise.resolve({ data: RESPONSES[name.value] });
    }

    return new Promise((resolve, reject) => {
      mutations.push({ resolve, reject });
    });
  });

  const client = new Transporter({ request });
  const store = client.createStore(client.rootStore);

  queries.forEach((query) => {
    store.register({ query });
  });
  store.mount();

  await flush();

  return {
    client,
    store,
    request,
    mutations,
    // Titles of the posts in the feed.
    titles: (name = 'FeedQuery') =>
      store.select(name).posts.map(({ title }) => title),
  };
};

const detach = (id) => (store) => {
  store.updateRoots((roots) => {
    roots.set('posts', (posts) => posts.detach(post(id)));
  });
};

// Deletes a post and removes it from the feed, but from no other root.
const deletePost = (id) => (store) => {
  store.delete(post(id));
  detach(id)(store);
};

describe('mutations', () => {
  it('send their variables and update the loaded queries', async () => {
    const { client, store, request, mutations, titles } = await setup(
      FEED_QUERY,
      FEATURED_QUERY,
    );
    const listener = jest.fn();
    store.select('FeedQuery');
    store.subscribe(listener);

    const mutation = client.mutate(SAVE_MUTATION, {
      variables: { title: 'New' },
    });

    expect(request).toHaveBeenLastCalledWith(
      SAVE_MUTATION.loc.source.body,
      { title: 'New' },
      SAVE_MUTATION,
    );
    expect(titles()).toEqual(['One', 'Two']);

    mutations[0].resolve(saved('1', { title: 'New' }));
    await mutation.settled;

    expect(titles()).toEqual(['New', 'Two']);
    expect(store.select('FeaturedQuery').featured.title).toBe('New');
    expect(mutation.cache.graphData.getQuery()).toEqual({
      savePost: { __typename: 'Post', id: '1', title: 'New' },
    });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('do not add their roots to the queries', async () => {
    const { client, mutations } = await setup(FEED_QUERY);

    const mutation = client.mutate(SAVE_MUTATION);
    mutations[0].resolve(saved('1', { title: 'New' }));
    await mutation.settled;

    expect(client.extract().FeedQuery.roots).toEqual({
      posts: [ref('1'), ref('2')],
    });
  });

  it('keep the data if they fail', async () => {
    const { client, mutations, titles } = await setup(FEED_QUERY);
    const updater = jest.fn();

    const mutation = client.mutate(SAVE_MUTATION, { updater });
    mutations[0].resolve({ errors: [{ message: 'Invalid title' }] });
    await mutation.settled;

    expect(mutation.resource.response).toBeInstanceOf(GraphQLError);
    expect(mutation.resource.response.message).toBe(
      'Error in mutation SavePost',
    );
    expect(updater).not.toHaveBeenCalled();
    expect(titles()).toEqual(['One', 'Two']);
  });
});

describe('updater', () => {
  const run = async (updater, response = saved('1', {})) => {
    const context = await setup(FEED_QUERY);

    const mutation = context.client.mutate(SAVE_MUTATION, { updater });
    context.mutations[0].resolve(response);
    await mutation.settled;

    return context;
  };

  it('receives the data of the mutation', async () => {
    const updater = jest.fn();
    await run(updater, saved('1', { title: 'New' }));

    expect(updater).toHaveBeenCalledTimes(1);
    expect(updater.mock.calls[0][1]).toEqual({
      savePost: { __typename: 'Post', id: '1', title: 'New' },
    });
  });

  it('inserts an entity and adds it to a collection', async () => {
    const { titles } = await run((store) => {
      store.insert('Post', '3', { id: '3', title: 'Three' });
      store.updateRoots((roots) => {
        roots.set('posts', (posts) => posts.prepend(post('3')));
      });
    });

    expect(titles()).toEqual(['Three', 'One', 'Two']);
  });

  it('updates an entity with values or based on the current values', async () => {
    const { titles } = await run((store) => {
      store.update(post('1'), { title: 'Uno' });
      store.update(post('2'), (record) => {
        record.set('title', (title) => `${title}!`);
      });
    });

    expect(titles()).toEqual(['Uno', 'Two!']);
  });

  it('sees the values of the response', async () => {
    const { titles } = await run(
      (store) => {
        store.update(post('1'), (record) => {
          record.set('title', (title) => `${title}!`);
        });
      },
      saved('1', { title: 'New' }),
    );

    expect(titles()).toEqual(['New!', 'Two']);
  });

  it('updates a root with arguments', async () => {
    const SEARCH_QUERY = gql`
      query SearchQuery {
        search(term: "a") {
          id
          title
        }
      }
    `;
    const searchKey = key('search', { term: 'a' });
    RESPONSES.SearchQuery = { roots: { [searchKey]: [ref('1')] }, entities };

    const { client, store, mutations } = await setup(SEARCH_QUERY);
    const mutation = client.mutate(SAVE_MUTATION, {
      updater: (writeStore) => {
        writeStore.updateRoots((roots) => {
          roots.set(['search', { term: 'a' }], (posts) =>
            posts.syncAppend([post('1'), post('2')]),
          );
        });
      },
    });
    mutations[0].resolve(saved('1', {}));
    await mutation.settled;

    expect(store.select('SearchQuery').search.map(({ id }) => id)).toEqual([
      '1',
      '2',
    ]);
  });

  it('deletes an entity', async () => {
    const { client, titles } = await run(deletePost('1'));

    expect(titles()).toEqual(['Two']);
    // The deleted entity is released.
    expect(client.extract().FeedQuery.entities.Post).not.toHaveProperty('1');
  });
});

describe('optimisticUpdater', () => {
  const rename = (title) => (store) => {
    store.update(post('1'), { title });
  };

  it('is replaced by the response', async () => {
    const { client, mutations, titles } = await setup(FEED_QUERY);

    const mutation = client.mutate(SAVE_MUTATION, {
      optimisticUpdater: rename('Optimistic'),
    });
    expect(titles()).toEqual(['Optimistic', 'Two']);

    mutations[0].resolve(saved('1', { title: 'Saved' }));
    await mutation.settled;

    expect(titles()).toEqual(['Saved', 'Two']);
  });

  it('is rolled back if the mutation fails', async () => {
    const { client, mutations, titles } = await setup(FEED_QUERY);

    const mutation = client.mutate(SAVE_MUTATION, {
      optimisticUpdater: rename('Optimistic'),
    });
    mutations[0].reject(new Error('Offline'));
    await mutation.settled;

    expect(titles()).toEqual(['One', 'Two']);
  });

  it('keeps the update of another mutation when it is rolled back', async () => {
    const { client, mutations, titles } = await setup(FEED_QUERY);

    const first = client.mutate(SAVE_MUTATION, {
      optimisticUpdater: rename('Optimistic'),
    });
    const second = client.mutate(SAVE_MUTATION);

    mutations[1].resolve(saved('2', { title: 'Saved' }));
    await second.settled;
    expect(titles()).toEqual(['Optimistic', 'Saved']);

    mutations[0].reject(new Error('Offline'));
    await first.settled;
    expect(titles()).toEqual(['One', 'Saved']);
  });

  it('keeps an update of a post that it has deleted', async () => {
    const { client, mutations, titles } = await setup(FEED_QUERY);

    const deletion = client.mutate(SAVE_MUTATION, {
      optimisticUpdater: deletePost('1'),
    });
    const update = client.mutate(SAVE_MUTATION);

    mutations[1].resolve(saved('1', { title: 'Saved' }));
    await update.settled;
    expect(titles()).toEqual(['Two']);

    mutations[0].reject(new Error('Offline'));
    await deletion.settled;
    expect(titles()).toEqual(['Saved', 'Two']);
  });
});

describe('overlapping mutations of the same post', () => {
  const append = (suffix) => (store) => {
    store.update(post('1'), (record) => {
      record.set('title', (title) => `${title}${suffix}`);
    });
  };

  const start = (client, suffix) =>
    client.mutate(SAVE_MUTATION, {
      optimisticUpdater: append(suffix),
      updater: append(suffix.toUpperCase()),
    });

  it('build on each other', async () => {
    const { client, mutations, titles } = await setup(FEED_QUERY);

    const first = start(client, 'a');
    const second = start(client, 'b');
    expect(titles()).toEqual(['Oneab', 'Two']);

    // The updater does not see the optimistic update of the second mutation,
    // which is still shown.
    mutations[0].resolve(saved('1', {}));
    await first.settled;
    expect(titles()).toEqual(['OneAb', 'Two']);

    mutations[1].resolve(saved('1', {}));
    await second.settled;
    expect(titles()).toEqual(['OneAB', 'Two']);
  });

  it('can finish in another order', async () => {
    const { client, mutations, titles } = await setup(FEED_QUERY);

    const first = start(client, 'a');
    const second = start(client, 'b');

    mutations[1].resolve(saved('1', {}));
    await second.settled;
    expect(titles()).toEqual(['OneBa', 'Two']);

    mutations[0].resolve(saved('1', {}));
    await first.settled;
    expect(titles()).toEqual(['OneBA', 'Two']);
  });

  it('do not keep the update of a mutation that fails', async () => {
    const { client, mutations, titles } = await setup(FEED_QUERY);

    const first = start(client, 'a');
    const second = start(client, 'b');

    mutations[0].reject(new Error('Offline'));
    await first.settled;
    expect(titles()).toEqual(['Oneb', 'Two']);

    mutations[1].resolve(saved('1', {}));
    await second.settled;
    expect(titles()).toEqual(['OneB', 'Two']);
  });

  it('do not add optimistic entities to the confirmed collections', async () => {
    const { client, mutations, titles } = await setup(FEED_QUERY);

    const insertion = client.mutate(SAVE_MUTATION, {
      optimisticUpdater: (store) => {
        store.insert('Post', 'temp', { id: 'temp', title: 'Temp' });
        store.updateRoots((roots) => {
          roots.set('posts', (posts) => posts.append(post('temp')));
        });
      },
    });
    const deletion = client.mutate(SAVE_MUTATION, { updater: deletePost('1') });

    mutations[1].resolve(saved('1', {}));
    await deletion.settled;
    expect(titles()).toEqual(['Two', 'Temp']);

    mutations[0].reject(new Error('Offline'));
    await insertion.settled;
    expect(titles()).toEqual(['Two']);
  });

  it('are independent of an optimistic updater that fails later', async () => {
    const { client, mutations, titles } = await setup(FEED_QUERY);
    let fail = false;

    const first = client.mutate(SAVE_MUTATION, {
      optimisticUpdater: (store) => {
        if (fail) {
          throw new Error('Failed');
        }
        append('a')(store);
      },
    });
    const second = start(client, 'b');
    const third = start(client, 'c');

    fail = true;
    mutations[1].resolve(saved('1', {}));
    await expect(second.settled).rejects.toThrow('Failed');
    expect(titles()).toEqual(['OneBc', 'Two']);

    mutations[0].resolve(saved('2', { title: 'Saved' }));
    await first.settled;
    mutations[2].resolve(saved('1', {}));
    await third.settled;
    expect(titles()).toEqual(['OneBC', 'Saved']);
  });

  it('do not restore optimistic updates after a reset', async () => {
    const { client, store, mutations, titles } = await setup(FEED_QUERY);

    const first = start(client, 'a');
    const second = start(client, 'b');

    client.reset();
    store.reset();
    store.register({ query: FEED_QUERY });
    await flush();

    mutations[0].reject(new Error('Offline'));
    await first.settled;
    expect(titles()).toEqual(['One', 'Two']);

    mutations[1].reject(new Error('Offline'));
    await second.settled;
    expect(titles()).toEqual(['One', 'Two']);
  });
});

describe('a mutation whose result cannot be applied', () => {
  const optimisticUpdater = (store) => {
    store.update(post('1'), { title: 'Optimistic' });
  };

  it('shows the response if the updater throws', async () => {
    const { client, mutations, titles } = await setup(FEED_QUERY);

    const mutation = client.mutate(SAVE_MUTATION, {
      optimisticUpdater,
      updater: (store) => {
        // Changes before the error are not applied.
        store.update(post('2'), { title: 'Changed' });
        throw new Error('Failed');
      },
    });
    mutations[0].resolve(saved('1', { title: 'Saved' }));

    await expect(mutation.settled).rejects.toThrow('Failed');
    expect(titles()).toEqual(['Saved', 'Two']);
  });

  it('is rolled back if the response is incomplete', async () => {
    const { client, mutations, titles } = await setup(FEED_QUERY);

    const mutation = client.mutate(SAVE_MUTATION, { optimisticUpdater });
    mutations[0].resolve({ data: { roots: {}, entities: {} } });

    await expect(mutation.settled).rejects.toThrow('Undefined value');
    expect(titles()).toEqual(['One', 'Two']);
  });
});

describe('deleting a post that a query still uses', () => {
  // The featured post is not removed from its root.
  it('updates the other queries and throws', async () => {
    const { client, store, mutations, titles } = await setup(
      FEATURED_QUERY,
      FEED_QUERY,
    );

    const mutation = client.mutate(SAVE_MUTATION, { updater: deletePost('1') });
    mutations[0].resolve(saved('1', {}));

    await expect(mutation.settled).rejects.toThrow('still in use');

    expect(titles()).toEqual(['Two']);
    expect(store.select('FeaturedQuery').featured.title).toBe('One');
  });

  it('updates the other queries if another root of the query changes', async () => {
    const { client, mutations, titles } = await setup(
      OVERVIEW_QUERY,
      FEED_QUERY,
    );

    const deletion = client.mutate(SAVE_MUTATION, { updater: deletePost('1') });
    mutations[0].resolve(saved('1', {}));

    await expect(deletion.settled).rejects.toThrow('[Post, 1] not found');

    expect(titles()).toEqual(['Two']);
    expect(titles('OverviewQuery')).toEqual(['One', 'Two']);

    // Updates that do not concern the query work as before.
    const update = client.mutate(SAVE_MUTATION, {
      updater: (store) => {
        store.insert('User', '1', { id: '1' });
      },
    });
    mutations[1].resolve(saved('3', { title: 'Three' }));
    await update.settled;
  });

  it('undoes an optimistic update and does not run the mutation', async () => {
    const { client, mutations, titles } = await setup(
      FEED_QUERY,
      FEATURED_QUERY,
    );

    expect(() =>
      client.mutate(SAVE_MUTATION, { optimisticUpdater: deletePost('1') }),
    ).toThrow('still in use');

    expect(mutations).toHaveLength(0);

    client.refresh();
    expect(titles()).toEqual(['One', 'Two']);
  });
});
