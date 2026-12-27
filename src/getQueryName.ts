import type { DocumentNode } from 'graphql';

export default function getQueryName(
  ast: DocumentNode,
  options: { name?: string } = {},
): string {
  const name =
    options.name ||
    ast.definitions.find((def) => def.kind === 'OperationDefinition')?.name
      ?.value;

  if (!name) {
    throw new Error('No query name found.');
  }

  return name;
}
