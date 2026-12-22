/* eslint-env jest */
import createHttpClient from '../src/createHttpClient';
import HttpError from '../src/errors/HttpError';

const respond = (body, init) => {
  global.fetch = jest.fn(() => Promise.resolve(new Response(body, init)));
};

const originalFetch = global.fetch;

afterEach(() => {
  global.fetch = originalFetch;
});

describe('createHttpClient', () => {
  it('returns the parsed body of a successful response', async () => {
    respond(JSON.stringify({ data: { a: 1 } }), { status: 200 });

    await expect(createHttpClient('/graphql', {})).resolves.toEqual({
      data: { a: 1 },
    });
    expect(global.fetch).toHaveBeenCalledWith('/graphql', {});
  });

  it('rejects a successful response that is not JSON', async () => {
    respond('not json', { status: 200 });

    // The error comes from Node's fetch, so it is not an instance of the
    // SyntaxError of the test environment.
    await expect(createHttpClient('/graphql')).rejects.toMatchObject({
      name: 'SyntaxError',
    });
  });

  it('throws an HttpError with the parsed JSON body', async () => {
    respond(JSON.stringify({ errors: [{ message: 'Bad' }] }), { status: 400 });

    const error = await createHttpClient('/graphql').catch((err) => err);

    expect(error).toBeInstanceOf(HttpError);
    expect(error.response.status).toBe(400);
    expect(error.data).toEqual({ errors: [{ message: 'Bad' }] });
  });

  it('throws an HttpError with the text of a body that is not JSON', async () => {
    respond('<html>Bad Gateway</html>', { status: 502 });

    const error = await createHttpClient('/graphql').catch((err) => err);

    expect(error).toBeInstanceOf(HttpError);
    expect(error.response.status).toBe(502);
    expect(error.data).toBe('<html>Bad Gateway</html>');
  });
});
