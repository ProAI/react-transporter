import gql from 'graphql-tag';
import { parse, print } from 'graphql';
import createRequest from '../src/network/createRequest';

const SOURCE = 'query MeQuery { me { ...F } } fragment F on User { id }';

const send = async (ast) => {
  const request = jest.fn(() => Promise.resolve({ data: {} }));

  await createRequest({ request }, ast, { id: '1' });

  return request.mock.calls[0];
};

describe('createRequest', () => {
  it('sends the source of a document', async () => {
    const ast = gql(SOURCE);

    expect(await send(ast)).toEqual([ast.loc.source.body, { id: '1' }, ast]);
  });

  it('prints a document without a source', async () => {
    // GraphQL Code Generator writes documents as plain objects.
    const ast = JSON.parse(JSON.stringify(parse(SOURCE, { noLocation: true })));

    expect(ast.loc).toBeUndefined();
    expect(await send(ast)).toEqual([print(parse(SOURCE)), { id: '1' }, ast]);
  });
});
