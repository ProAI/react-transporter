import type { DocumentNode } from 'graphql';
import type { ComponentType, LazyExoticComponent } from 'react';
import type Collection from './Collection';
import type Link from './Link';
import type { Register } from './Register';

// Registered types (see Register)
// -----------------------------------------------------------------------------

type Registered<Name extends string, Default> =
  Register extends Record<Name, infer Type> ? Type : Default;

export type EntityId = Registered<'id', string | number>;

export type Entity = Registered<
  'entity',
  { __typename: string; id: any; [key: string]: any }
>;

export type LoadedQueries = Registered<'loadedQueries', Record<string, any>>;

type SerializedDate = Registered<'date', string>;

export type EntityTypename = Entity['__typename'];

export type EntityByTypename<Typename extends EntityTypename> =
  string extends EntityTypename
    ? Entity
    : Extract<Entity, { __typename: Typename }>;

export type QueryRequestData = Partial<
  Omit<Registered<'query', Record<string, any>>, '__typename'>
>;

export type MutationRequestData = Partial<
  Omit<Registered<'mutation', Record<string, any>>, '__typename'>
>;

export type RequestData = QueryRequestData & MutationRequestData;

// The data of a document. It is not limited to the registered root types,
// because a document can select some fields of an entity only and use aliases.
// The registered types are the default for documents without types.
export type DocumentData = Record<string, any>;

// Documents
// -----------------------------------------------------------------------------

export type Variables = Record<string, any>;

// Compatible with the TypedDocumentNode of @graphql-typed-document-node/core,
// which GraphQL Code Generator uses.
export interface TypedDocumentNode<
  Data = any,
  DocumentVariables = any,
> extends DocumentNode {
  __apiType?: (variables: DocumentVariables) => Data;
}

// Description of a query to load (see preload()).
export type QueryDescription<Data extends DocumentData = any> = {
  query: TypedDocumentNode<Data>;
  variables?: Variables;
};

// Entities
// -----------------------------------------------------------------------------

export type EntityRef<Type extends Entity> = {
  __typename: Type['__typename'];
  id: EntityId;
};

export type EntityInstance<Type extends Entity> = Type | EntityRef<Type>;

export type StoredEntityRef<Type extends Entity = Entity> = [
  Type['__typename'],
  EntityId,
];

// Containers
// -----------------------------------------------------------------------------

export type QueryOptions = {
  name?: string;
  variables?: Variables;
  refetchInterval?: number;
  refetchIntervalInBackground?: boolean;
};

export type StoreNode = {
  // Adds the query to the store without waiting for it (also in sync mode), so
  // that child containers can select it.
  register: (description: QueryDescription) => void;
  read: <Data extends DocumentData = QueryRequestData>(
    description: QueryDescription<Data>,
  ) => Data;
  load: <Data extends DocumentData = QueryRequestData>(
    query: TypedDocumentNode<Data>,
    options?: QueryOptions,
  ) => Data;
  select: <Name extends keyof LoadedQueries, Data = LoadedQueries[Name]>(
    name: Name,
  ) => Data;
  selectFragment: <Type extends Entity>(
    name: string,
    entity: EntityInstance<Type>,
  ) => Type;
};

export type ContainerComponent = ComponentType<any>;

export type ContainerErrorProps = { error: Error; reset: () => void };

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export type ContainerConfig<LoadedComponentProps, Props = {}> = {
  component:
    | ComponentType<LoadedComponentProps>
    | LazyExoticComponent<ComponentType<LoadedComponentProps>>;
  data?: (store: StoreNode, props: Props) => LoadedComponentProps;
  throwOnError?: boolean;
  waitForAll?: boolean;
  syncMode?: boolean;
  renderer?: (component: ContainerComponent) => ContainerComponent;
  // Both get the props of the container.
  error?: ComponentType<Props & ContainerErrorProps>;
  loading?: ComponentType<Props>;
};

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export type NodeConfig<LoadedComponentProps, Props = {}> = {
  component: ComponentType<LoadedComponentProps>;
  data?: (store: StoreNode, props: Props) => LoadedComponentProps;
};

// Updaters
// -----------------------------------------------------------------------------

type EntityAttributes<Type> = Omit<Type, '__typename' | 'id'>;

// An entity as it is stored: a Link, if it has an id. Otherwise it is embedded,
// so it is an object with its attributes.
export type StoredEntity<Type> = 0 extends 1 & Type
  ? any
  : Type extends { id: any }
    ? Link<Type & Entity>
    : { [Key in keyof Type]: InputValue<Type[Key]> };

// The current value of an attribute: a stored entity, or a Collection for a
// list of entities.
type InputCollection<V> = V extends Entity[] ? Collection<V[number]> : V;
type InputLink<V> = V extends Entity ? StoredEntity<V> : InputCollection<V>;
type InputValue<V> = V extends null
  ? InputLink<NonNullable<V>> | null
  : InputLink<V>;

// The new value of an attribute.
type OutputCollection<V> = V extends Entity[]
  ? Collection<V[number]> | Array<Partial<V[number]> | StoredEntity<V[number]>>
  : V;
type OutputLink<V> = V extends Entity
  ? Link<V> | Partial<V> | StoredEntity<V>
  : OutputCollection<V>;
type OutputDate<V> = V extends SerializedDate ? Date | V : OutputLink<V>;
type OutputValue<V> = V extends null
  ? OutputLink<NonNullable<V>> | null
  : OutputDate<V>;

// TODO: TypeScript does not check for excess properties on return types, so
// { notExistingKey: 'test' } is an error for OutputValue<V>, but not for
// ((value: InputValue<V>) => OutputValue<V>).
// Ref: https://stackoverflow.com/questions/63258306/how-to-force-typescript-excess-property-check-on-function-return-value
export type ResolveValue<V> =
  OutputValue<V> | ((value: InputValue<V>) => OutputValue<V>);

export type StoreRecord<Type> = {
  // The key can include the arguments of the field.
  set: <Key extends keyof Type>(
    rawKey: Key | [Key, Variables],
    resolve: ResolveValue<
      EntityAttributes<Type>[Key & keyof EntityAttributes<Type>]
    >,
  ) => void;
  fill: (values: StoreRecordValues<Type>) => void;
};

export type StoreRecordValues<Type> = Partial<{
  [Key in keyof Type]: ResolveValue<
    EntityAttributes<Type>[Key & keyof EntityAttributes<Type>]
  >;
}>;

export type StoreRootRecord = {
  set: (rawKey: string | [string, Variables], resolve: any) => void;
  fill: (values: Record<string, any>) => void;
};

export type WriteStore = {
  insert: <Typename extends EntityTypename>(
    type: Typename,
    id: EntityId,
    values:
      | StoreRecordValues<EntityByTypename<Typename>>
      | ((record: StoreRecord<EntityByTypename<Typename>>) => void),
  ) => void;
  update: <Type extends Entity>(
    entity: EntityInstance<Type>,
    values: StoreRecordValues<Type> | ((record: StoreRecord<Type>) => void),
  ) => void;
  updateRoots: (resolve: (record: StoreRootRecord) => void) => void;
  delete: (entity: EntityInstance<Entity>) => void;
};

// Dispatcher
// -----------------------------------------------------------------------------

export type RequestOptions<Data extends DocumentData = any> = {
  variables?: Variables;
  // Only for queries: refetches while the component is mounted.
  refetchInterval?: number;
  refetchIntervalInBackground?: boolean;
  // Only for mutations. The optimistic updater can run several times: it runs
  // again if another mutation finishes first, so it should have no side effects.
  // The updater runs once and does not see optimistic updates.
  optimisticUpdater?: (store: WriteStore) => void;
  updater?: (store: WriteStore, data: Data) => void;
};

export type RequestState = {
  // Null until the request has finished.
  ok: boolean | null;
  loading: boolean;
  executed: boolean;
  error: Error | null;
};

export type RequestDispatch<Data extends DocumentData = any> = (
  dispatchOptions?: RequestOptions<Data>,
) => Promise<Data>;

export type Dispatch = <Data extends DocumentData = RequestData>(
  ast: TypedDocumentNode<Data>,
  options?: RequestOptions<Data>,
) => Promise<Data>;

// Transporter
// -----------------------------------------------------------------------------

export type TransporterConfig = {
  request: (
    query: string,
    variables: Variables | undefined,
    document: TypedDocumentNode,
  ) => Promise<any>;
  formatError?: (error: any) => unknown;
  formatContainerError?: (error: any) => unknown;
  // The data extracted on the server (see Transporter.extract()).
  cache?: Record<string, any>;
  // Whether queries run on the server, for all queries or per query.
  ssr?: boolean | ((query: TypedDocumentNode) => boolean);
  // Called on the server when a container renders its loading component,
  // because a query does not run there.
  onSkip?: (skip: { query: string; container: string | undefined }) => void;
};

export type GraphQLErrorMessage = {
  message: string;
  locations?: { line: number; column: number }[];
  path?: (string | number)[];
  extensions?: { code?: string; [key: string]: any };
};

// The errors of a response are never empty.
export type GraphQLErrors = [GraphQLErrorMessage, ...GraphQLErrorMessage[]];
