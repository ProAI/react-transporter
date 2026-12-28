import stringify from './stringify';
import type { Variables } from './types';

// Identifies the data of a query: its name and variables. A query without
// variables is identified by its name.
export default function getRequestKey(
  name: string,
  variables?: Variables,
): string {
  const args = variables ? stringify(variables) : '{}';

  return args === '{}' ? name : `${name}(${args})`;
}
