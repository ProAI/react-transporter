import gql from 'graphql-tag';
import DataSet from '../src/network/DataSet';
import buildGraphDataSet from '../src/network/buildGraphDataSet';

const build = (ast, data, variables) =>
  buildGraphDataSet({
    request: { ast, options: { variables } },
    data: new DataSet(data),
  }).getQuery();

const DATA = {
  roots: { node: { __ref: ['Post', '1'] } },
  entities: { Post: { 1: { id: '1', title: 'Hello' } } },
};

describe('inline fragments', () => {
  it('are included if the type matches', () => {
    const ast = gql`
      query NodeQuery {
        node {
          id
          ... on Post {
            title
          }
          ... on User {
            name
          }
        }
      }
    `;

    expect(build(ast, DATA)).toEqual({
      node: { __typename: 'Post', id: '1', title: 'Hello' },
    });
  });

  it('are always included without a type', () => {
    const ast = gql`
      query NodeQuery {
        ... {
          node {
            id
            ... {
              title
            }
          }
        }
      }
    `;

    expect(build(ast, DATA)).toEqual({
      node: { __typename: 'Post', id: '1', title: 'Hello' },
    });
  });

  it('ignore the arguments of the roots of a mutation', () => {
    const ast = gql`
      mutation SaveNode($id: ID!) {
        ... {
          node(id: $id) {
            id
          }
        }
      }
    `;

    expect(build(ast, DATA, { id: '1' })).toEqual({
      node: { __typename: 'Post', id: '1' },
    });
  });

  it('without a type report the path of an undefined value', () => {
    const ast = gql`
      query NodeQuery {
        ... {
          node(id: "2") {
            id
          }
        }
      }
    `;

    expect(() => build(ast, DATA)).toThrow(
      `Query "NodeQuery" at [node]: Undefined value.`,
    );
  });
});
