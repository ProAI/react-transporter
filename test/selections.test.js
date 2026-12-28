import gql from 'graphql-tag';
import DataSet from '../src/network/DataSet';
import QueryCache from '../src/network/QueryCache';
import key from '../src/key';

const userRef = (id) => ({ __ref: ['User', id] });

const DATA = {
  roots: {
    me: userRef('1'),
    [key('user', { id: '1' })]: userRef('1'),
    [key('user', { id: '2' })]: userRef('2'),
    shop: { name: 'Shop', prices: [{ amount: 1, currency: 'EUR' }] },
  },
  entities: {
    User: {
      1: { id: '1', name: 'One', email: 'one@example.com' },
      2: { id: '2', name: 'Two', email: 'two@example.com' },
    },
  },
};

const createCache = (ast, variables, data = DATA) =>
  new QueryCache({ ast, options: { variables } }, new DataSet(data));

const getData = (...args) => createCache(...args).graphData.getQuery();

const rename = (id, name) =>
  new DataSet({ entities: { User: { [id]: { name } } } });

const user = (id, values) => ({ __typename: 'User', id, ...values });

describe('aliases', () => {
  const ALIAS_QUERY = gql`
    query AliasQuery {
      first: user(id: "1") {
        label: name
      }
      second: user(id: "2") {
        label: name
      }
    }
  `;

  it('keep the same field with other arguments apart', () => {
    expect(getData(ALIAS_QUERY)).toEqual({
      first: user('1', { label: 'One' }),
      second: user('2', { label: 'Two' }),
    });
  });

  it('are kept after updates', () => {
    const cache = createCache(ALIAS_QUERY);

    // The second update is based on the data that the first commit has rebuilt.
    ['x', 'y'].forEach((name) => {
      cache.addUpdate(rename('2', name));
      cache.commit();

      expect(cache.graphData.getQuery()).toEqual({
        first: user('1', { label: 'One' }),
        second: user('2', { label: name }),
      });
    });
  });

  it('keep all subfields of a field without an id after an update', () => {
    const cache = createCache(gql`
      query ShopQuery {
        me {
          name
        }
        a: shop {
          prices {
            amount
          }
        }
        b: shop {
          name
          prices {
            currency
          }
        }
      }
    `);

    cache.addUpdate(rename('1', 'x'));
    cache.commit();
    cache.addUpdate(rename('1', 'y'));
    cache.commit();

    expect(cache.graphData.getQuery()).toEqual({
      me: user('1', { name: 'y' }),
      a: { prices: [{ amount: 1 }] },
      b: { name: 'Shop', prices: [{ currency: 'EUR' }] },
    });
  });
});

describe('a field that is selected several times', () => {
  it('has all selected subfields', () => {
    const ast = gql`
      query MeQuery {
        me {
          name
        }
        ... {
          me {
            email
          }
        }
      }
    `;

    expect(getData(ast)).toEqual({
      me: user('1', { name: 'One', email: 'one@example.com' }),
    });
  });
});

describe('@include and @skip', () => {
  const NAME = { me: user('1', { name: 'One' }) };
  const NAME_AND_EMAIL = {
    me: user('1', { name: 'One', email: 'one@example.com' }),
  };

  // The server does not send fields that are not included.
  const MISSING_QUERY = gql`
    query MissingQuery($yes: Boolean!, $no: Boolean!) {
      me {
        name
      }
      a: missing @include(if: $no) {
        id
      }
      b: missing @skip(if: $yes) {
        id
      }
      c: missing @include(if: $yes) @skip(if: $yes) {
        id
      }
      d: missing @include(if: false) {
        id
      }
    }
  `;

  it('leave out fields', () => {
    const cache = createCache(MISSING_QUERY, { yes: true, no: false });

    expect(cache.graphData.getQuery()).toEqual(NAME);

    cache.addUpdate(rename('1', 'x'));
    cache.commit();

    expect(cache.graphData.getQuery()).toEqual({
      me: user('1', { name: 'x' }),
    });
  });

  it('keep fields that are included', () => {
    const ast = gql`
      query MeQuery($yes: Boolean!, $no: Boolean!) {
        me {
          name @include(if: $yes)
          email @skip(if: $no)
        }
      }
    `;

    expect(getData(ast, { yes: true, no: false })).toEqual(NAME_AND_EMAIL);
  });

  it('use the default value of a variable', () => {
    const ast = gql`
      query MeQuery($withEmail: Boolean = true) {
        me {
          name
          email @include(if: $withEmail)
        }
      }
    `;

    expect(getData(ast)).toEqual(NAME_AND_EMAIL);
    expect(getData(ast, { withEmail: false })).toEqual(NAME);
  });

  it('work on fragments', () => {
    const ast = gql`
      query MeQuery($on: Boolean!) {
        me {
          name
          ... @include(if: $on) {
            email
          }
          ...UserFragment @include(if: $on)
        }
      }

      fragment UserFragment on User {
        email
      }
    `;

    const on = createCache(ast, { on: true }).graphData;
    const off = createCache(ast, { on: false }).graphData;

    expect(on.getQuery()).toEqual(NAME_AND_EMAIL);
    expect(on.getFragment('UserFragment', 'User', '1')).toBeTruthy();

    expect(off.getQuery()).toEqual(NAME);
    expect(off.getFragment('UserFragment', 'User', '1')).toBeUndefined();
  });
});

describe('variables in field arguments', () => {
  const POSTS_QUERY = gql`
    query PostsQuery($first: Int = 3, $after: String) {
      posts(first: $first, after: $after) {
        title
      }
    }
  `;

  const getTitle = (variables, args) => {
    const roots = { [key('posts', args)]: [{ title: 'Hello' }] };
    const cache = createCache(POSTS_QUERY, variables, { roots });

    // The data that a commit rebuilds has the same keys.
    cache.addUpdate(new DataSet({ roots }));
    cache.commit();

    expect(Object.keys(cache.data.getRoots())).toEqual(Object.keys(roots));

    return cache.graphData.getQuery().posts[0].title;
  };

  it('use the default value if they are missing', () => {
    expect(getTitle(undefined, { first: 3 })).toBe('Hello');
    expect(getTitle({ first: undefined }, { first: 3 })).toBe('Hello');
  });

  it('do not use the default value if they are set', () => {
    expect(getTitle({ first: 5 }, { first: 5 })).toBe('Hello');
    expect(getTitle({ first: null }, {})).toBe('Hello');
  });

  it('are left out if they are missing and have no default value', () => {
    expect(key('posts', { first: 3, after: undefined })).toBe(
      'posts({"first":3})',
    );
    expect(key('posts', { after: undefined })).toBe('posts');
  });
});

describe('the data of a fragment', () => {
  const FRAGMENT_QUERY = gql`
    query FragmentQuery {
      me {
        ...UserFragment
      }
      user(id: "2") {
        name
      }
    }

    fragment UserFragment on User {
      name
    }
  `;

  const getFragment = (cache) =>
    cache.graphData.getFragment('UserFragment', 'User', '1');

  it('stays the same object if another entity changes', () => {
    const cache = createCache(FRAGMENT_QUERY);
    const fragment = getFragment(cache);

    cache.addUpdate(rename('2', 'x'));
    cache.commit();

    expect(cache.graphData.getQuery().user.name).toBe('x');
    expect(getFragment(cache)).toBe(fragment);
  });

  it('is a new object if its entity changes', () => {
    const cache = createCache(FRAGMENT_QUERY);
    const fragment = getFragment(cache);

    cache.addUpdate(rename('1', 'x'));
    cache.commit();

    expect(getFragment(cache)).not.toBe(fragment);
    expect(getFragment(cache)).toEqual(user('1', { name: 'x' }));
  });
});
