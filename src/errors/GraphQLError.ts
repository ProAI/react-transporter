import type { GraphQLErrors } from '../types';

class GraphQLError extends Error {
  errors: GraphQLErrors;

  constructor(message: string, errors: GraphQLErrors) {
    super(message);

    this.errors = errors;
    this.name = 'GraphQLError';
  }
}

export default GraphQLError;
