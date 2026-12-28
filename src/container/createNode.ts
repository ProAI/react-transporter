import { createElement, useContext, type FC } from 'react';
import TransporterContext from '../TransporterContext';
import type { NodeConfig, StoreNode } from '../types';

class NodeStore implements StoreNode {
  store: StoreNode;

  constructor(store: StoreNode) {
    this.store = store;
  }

  register = (): never => {
    throw new Error(
      'register() cannot be called on a node, only on a container.',
    );
  };

  load = (): never => {
    throw new Error('load() cannot be called on a node, only on a container.');
  };

  read = (): never => {
    throw new Error('read() cannot be called on a node, only on a container.');
  };

  select: StoreNode['select'] = (...args) => this.store.select(...args);

  selectFragment: StoreNode['selectFragment'] = (...args) =>
    this.store.selectFragment(...args);
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export default function createNode<LoadedComponentProps, Props = {}>(
  config: NodeConfig<LoadedComponentProps, Props>,
): FC<Props> {
  const { component, ...options } = config;

  if (!config.component) {
    throw new Error(
      'React Transporter Node: You must define a node component.',
    );
  }

  const resolveData = options.data || (() => undefined as any);

  function ContainerNode(props: Props) {
    const context = useContext(TransporterContext);

    // The store of a container has a parent, the root store of the provider has
    // none.
    if (!context?.store.parentStore) {
      throw new Error(
        'React Transporter Node: A node must be wrapped in a container.',
      );
    }

    const { client, store } = context;

    try {
      return createElement<any>(
        component,
        resolveData(new NodeStore(store), props),
      );
    } catch (rawError) {
      if (rawError instanceof Promise) {
        throw new Error(
          'React Transporter Node: Query requested before loaded. Wrap node into another container.',
          { cause: rawError },
        );
      }

      throw client.formatContainerError
        ? client.formatContainerError(rawError)
        : rawError;
    }
  }

  const name = component.displayName || component.name;
  ContainerNode.displayName = name ? `ContainerNode(${name})` : 'ContainerNode';

  return ContainerNode;
}
