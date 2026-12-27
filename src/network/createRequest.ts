import GraphQLError from '../errors/GraphQLError';
import type Transporter from '../Transporter';
import type { TypedDocumentNode, Variables } from '../types';
import type { Response } from './types';

export default function createRequest(
  client: Transporter,
  ast: TypedDocumentNode,
  variables?: Variables,
): Promise<Response> {
  const request = client
    // The document is passed, too, e.g. to send some operations to another
    // endpoint depending on their directives.
    .request(ast.loc!.source.body, variables, ast)
    .then((data) => {
      if (data.errors) {
        const node = ast.definitions.find(
          (def) => def.kind === 'OperationDefinition',
        );

        const operation = node?.operation;
        const name = node?.name?.value;

        const message = `Error in ${operation} ${name}`;

        throw new GraphQLError(message, data.errors);
      }

      return data;
    });

  if (client.formatError) {
    return request.catch((error) => {
      throw client.formatError!(error);
    });
  }

  return request;
}
