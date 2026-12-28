// Type tests for an app that has not registered its schema.
import React from 'react';
import type { DocumentNode } from 'graphql';
import {
  Link,
  createContainer,
  ref,
  useDispatcher,
  type WriteStore,
} from 'react-transporter';

// TypedDocumentNode of @graphql-typed-document-node/core
interface CodegenDocumentNode<Data, Variables> extends DocumentNode {
  __apiType?: (variables: Variables) => Data;
}

interface UserQuery {
  user: { name: string };
}

declare const TYPED_QUERY: CodegenDocumentNode<UserQuery, { id: string }>;
declare const UNTYPED_QUERY: DocumentNode;
declare const store: WriteStore;

function View({ name }: { name: string }) {
  return <p>{name}</p>;
}

createContainer({
  component: View,
  data: (node) => ({ name: node.load(TYPED_QUERY).user.name }),
});

createContainer({
  component: View,
  // @ts-expect-error unknown field of a typed document
  data: (node) => ({ name: node.load(TYPED_QUERY).unknown }),
});

createContainer({
  component: View,
  data: (node) => ({ name: node.load(UNTYPED_QUERY).user.name }),
});

createContainer({
  component: View,
  data: (node) => ({ name: node.select('AnyQuery').user.name }),
});

export function useTest() {
  const [dispatch] = useDispatcher();

  return dispatch(TYPED_QUERY).then((data) => data.user.name);
}

store.insert('User', '1', { name: 'x' });
store.update(ref('User', 1), (record) => {
  record.set('name', 'x');
  record.set('bestPost', new Link(ref('Post', 1)));
  record.set(['posts', { first: 3 }], (posts: any) =>
    posts.all().filter((post: any) => post.title),
  );
});
