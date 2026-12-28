// Type tests for an app that has registered its schema. They are only type
// checked: @ts-expect-error fails if the line has no error.
import React from 'react';
import type { DocumentNode } from 'graphql';
import {
  Collection,
  Link,
  Transporter,
  createContainer,
  createNode,
  preload,
  ref,
  useDispatcher,
  useMutation,
  useQuery,
  type TypedDocumentNode,
  type WriteStore,
} from 'react-transporter';

type User = {
  __typename: 'User';
  id: string;
  name: string;
  born: `${number}-${number}`;
  bestPost: Post | null;
  posts: Post[];
  budget: Money;
};

type Post = { __typename: 'Post'; id: string; title: string };

// Embedded types without an id
type Money = { __typename: 'Money'; amount: number; paidBy: User };
type Answer = { __typename: 'Answer'; position: number; author: User };

type Quiz = { __typename: 'Quiz'; id: string; answers: Answer[] };

declare module 'react-transporter' {
  interface Register {
    entity: User | Post | Money | Answer | Quiz;
    query: { __typename: 'Query'; user: User };
    mutation: { __typename: 'Mutation'; save: User };
    loadedQueries: { UserQuery: { user: User } };
    id: string;
    date: `${number}-${number}`;
  }
}

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;

declare function expectType<Expected>(): <Actual>(
  value: Actual,
  ...error: Equal<Actual, Expected> extends true ? [] : [never]
) => void;

declare const USER_QUERY: TypedDocumentNode<{ user: User }>;
declare const SAVE_USER: TypedDocumentNode<{ save: User }>;
// GraphQL Code Generator only adds the selected fields, by their alias.
type PartialUser = { __typename: 'User'; id: string; name: string };
declare const PARTIAL_QUERY: TypedDocumentNode<{ me: PartialUser }>;
declare const PARTIAL_MUTATION: TypedDocumentNode<{ save: PartialUser }>;
declare const UNTYPED_QUERY: DocumentNode;
declare const store: WriteStore;
declare const user: User;
declare const post: Post;
declare const answer: Answer;

function View({ user: { name } }: { user: User }) {
  return <p>{name}</p>;
}

// Containers and nodes
// -----------------------------------------------------------------------------

const UserContainer = createContainer({
  component: View,
  data: (node, props: { slug: string }) => ({
    user: node.load(USER_QUERY, { variables: props }).user,
  }),
});

export const valid = <UserContainer slug="a" />;
// @ts-expect-error missing prop
export const invalid = <UserContainer />;

// @ts-expect-error unknown option
createContainer({ component: View, laoding: View });

// @ts-expect-error wrong type of data
createContainer({ component: View, data: () => ({ user: 1 }) });

createNode({
  component: View,
  data: (node) => ({ user: node.select('UserQuery').user }),
});

createNode({
  component: View,
  // @ts-expect-error unknown query name
  data: (node) => ({ user: node.select('UnknownQuery').user }),
});

createNode({
  component: View,
  data: (node, props: { user: User }) => ({
    user: node.selectFragment('UserFragment', props.user),
  }),
});

// Documents that select some fields only
// -----------------------------------------------------------------------------

createContainer({
  component: View,
  data: (node) => {
    const data = node.load(PARTIAL_QUERY);

    expectType<{ me: PartialUser }>()(data);
    expectType<{ me: PartialUser }>()(node.read(preload(PARTIAL_QUERY)));
    // @ts-expect-error field is not selected
    data.me.posts;

    // A document without types has the registered root type.
    expectType<User | undefined>()(node.load(UNTYPED_QUERY).user);

    return { user };
  },
});

export function usePartialTest() {
  const [dispatch] = useDispatcher();

  const mutation = useMutation(PARTIAL_MUTATION, {
    updater: (_, data) => {
      expectType<PartialUser>()(data.save);
    },
  });

  expectType<Promise<{ save: PartialUser }>>()(mutation.dispatch());
  expectType<Promise<{ me: PartialUser }>>()(dispatch(PARTIAL_QUERY));

  return useQuery(PARTIAL_QUERY);
}

// Hooks
// -----------------------------------------------------------------------------

export function useTest() {
  const mutation = useMutation(SAVE_USER, {
    updater: (_, data) => {
      expectType<User>()(data.save);
      // @ts-expect-error unknown field
      data.unknown;
    },
  });

  expectType<boolean | null>()(mutation.ok);
  expectType<Error | null>()(mutation.error);
  expectType<Promise<{ save: User }>>()(mutation.dispatch());

  // @ts-expect-error the result is an object
  const [state] = useQuery(USER_QUERY);

  return state;
}

// Entities
// -----------------------------------------------------------------------------

// @ts-expect-error unknown typename
ref('Unknown', 'x');

// @ts-expect-error wrong type of id
ref('User', 1);

expectType<Link<Post>[]>()(new Collection([post]).all());
expectType<Link<Post>[]>()(new Collection([new Link(post)]).all());
expectType<Link<Post>[]>()(new Collection([ref('Post', '1')]).all());

// Updaters
// -----------------------------------------------------------------------------

store.insert('User', '1', (record) => {
  record.set('name', 'x');
  record.set('name', (name) => name.trim());
  record.set('born', new Date());
  record.set('bestPost', null);
  record.set('bestPost', new Link(post));
  record.set('bestPost', (link) => {
    expectType<Link<Post> | null>()(link);

    return link;
  });

  // @ts-expect-error wrong type of value
  record.set('name', 1);

  // @ts-expect-error unknown key
  record.set('unknown', 1);
});

// The items of a collection are links, if they have an id.
store.update(user, (record) => {
  record.set(['posts', { first: 3 }], (posts) => {
    const existing = posts.all();

    expectType<Link<Post>[]>()(existing);
    // @ts-expect-error a link has no attributes
    existing[0].title;

    return posts.prepend(post).detach(existing.slice(-1));
  });
  record.set('posts', (posts) =>
    posts.all().filter((link) => !link.equals(new Link(post))),
  );
});

// Entities without an id are objects. Their attributes are stored values, too.
store.update(ref('Quiz', '1'), (record) => {
  record.set('answers', (answers) => {
    const [first] = answers.all();

    expectType<number>()(first.position);
    expectType<Link<User>>()(first.author);

    return [
      ...answers.all().filter(({ position }) => position !== 1),
      { position: 1 },
    ];
  });
  record.set('answers', (answers) => answers.append(answer));
});

store.update(user, (record) => {
  record.set('budget', (budget) => {
    expectType<number>()(budget.amount);
    expectType<Link<User>>()(budget.paidBy);

    return { ...budget, amount: budget.amount + 1 };
  });
});

store.insert('Post', '1', { title: 'x' });
// @ts-expect-error key of another type
store.insert('Post', '1', { name: 'x' });

store.delete(ref('User', '1'));

// Transporter
// -----------------------------------------------------------------------------

new Transporter({ request: async () => ({}) }).run([
  preload(USER_QUERY, { slug: 'a' }),
]);

// @ts-expect-error request is required
new Transporter({});
