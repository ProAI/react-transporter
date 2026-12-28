import { PassThrough } from 'stream';
import React from 'react';
import gql from 'graphql-tag';
import { renderToPipeableStream } from 'react-dom/server';
import Transporter from '../src/Transporter';
import TransporterProvider from '../src/TransporterProvider';
import createContainer from '../src/container/createContainer';
import createNode from '../src/container/createNode';

// Jest runs without window, so the containers render as on the server.

const ME_QUERY = gql`
  query MeQuery {
    me {
      id
      name
    }
  }
`;

const RESPONSE = {
  data: {
    roots: { me: { __ref: ['User', '1'] } },
    entities: { User: { 1: { id: '1', name: 'One' } } },
  },
};

const createClient = (options) =>
  new Transporter({
    request: () => Promise.resolve(RESPONSE),
    ssr: true,
    ...options,
  });

// Resolves with the html and the messages of the errors, when everything has
// loaded.
const renderElement = (element) =>
  new Promise((resolve) => {
    const errors = [];
    const chunks = [];
    const output = new PassThrough();

    output.on('data', (chunk) => chunks.push(chunk));
    output.on('end', () => {
      resolve({ html: Buffer.concat(chunks).toString(), errors });
    });

    const { pipe } = renderToPipeableStream(element, {
      onAllReady: () => pipe(output),
      onShellError: () => resolve({ html: null, errors }),
      onError: (error) => {
        errors.push(error.message);
      },
    });
  });

const render = (element, client = createClient()) =>
  renderElement(
    <TransporterProvider client={client}>{element}</TransporterProvider>,
  );

const Name = ({ name }) => <p>{name}</p>;
const Failure = ({ error }) => <b>{error.message}</b>;

const NameNode = createNode({
  component: Name,
  data: (store) => ({ name: store.select('MeQuery').me.name }),
});

describe('createNode', () => {
  const MeContainer = createContainer({
    component: NameNode,
    data: (store) => {
      store.load(ME_QUERY);

      return {};
    },
  });

  it('reads the data of a container', async () => {
    const { html, errors } = await render(<MeContainer />);

    expect(errors).toEqual([]);
    expect(html).toContain('<p>One</p>');
  });

  it('reads the data of an outer container', async () => {
    const Inner = createContainer({ component: NameNode });
    const Outer = createContainer({
      component: Inner,
      data: (store) => {
        store.load(ME_QUERY);

        return {};
      },
    });

    const { html, errors } = await render(<Outer />);

    expect(errors).toEqual([]);
    expect(html).toContain('<p>One</p>');
  });

  it('throws without a container', async () => {
    const message =
      'React Transporter Node: A node must be wrapped in a container.';

    expect((await render(<NameNode />)).errors).toEqual([message]);
    expect((await renderElement(<NameNode />)).errors).toEqual([message]);
  });
});

describe('formatContainerError', () => {
  const createFormatter = () =>
    jest.fn((error) => new Error(`Formatted: ${error.message}`));

  it('is not called while a container is loading', async () => {
    const formatContainerError = createFormatter();

    const MeContainer = createContainer({
      component: Name,
      data: (store) => ({ name: store.load(ME_QUERY).me.name }),
      error: Failure,
    });

    const { html, errors } = await render(
      <MeContainer />,
      createClient({ formatContainerError }),
    );

    expect(formatContainerError).not.toHaveBeenCalled();
    expect(errors).toEqual([]);
    expect(html).toContain('<p>One</p>');
  });

  it('formats the errors of a container', async () => {
    const BrokenContainer = createContainer({
      component: Name,
      data: () => {
        throw new Error('broken');
      },
      error: Failure,
    });

    const { html } = await render(
      <BrokenContainer />,
      createClient({ formatContainerError: createFormatter() }),
    );

    expect(html).toContain('<b>Formatted: broken</b>');
  });

  it('is not called for a node whose query is still loading', async () => {
    const formatContainerError = createFormatter();

    const RegisterContainer = createContainer({
      component: NameNode,
      data: (store) => {
        store.register({ query: ME_QUERY });

        return {};
      },
    });

    const { errors } = await render(
      <RegisterContainer />,
      createClient({ formatContainerError }),
    );

    expect(formatContainerError).not.toHaveBeenCalled();
    expect(errors).toEqual([
      expect.stringContaining('Query requested before loaded.'),
    ]);
  });
});
