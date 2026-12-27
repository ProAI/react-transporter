// Describes the GraphQL schema of an app. It is empty, so that an app can add
// its own types. Everything that is not registered is loosely typed.
//
// declare module 'react-transporter' {
//   interface Register {
//     entity: User | Post; // union of all types with __typename and id
//     query: Query; // root query type
//     mutation: Mutation; // root mutation type
//     loadedQueries: { UserQuery: { user: User } }; // data by query name
//     id: string; // type of entity ids
//     date: string; // type of serialized dates, can be set with a Date
//   }
// }
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Register {}
