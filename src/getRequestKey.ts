import type { Variables } from './types';

// Like JSON.stringify, but with sorted object keys, so that the order in which
// variables are defined does not matter.
const stringify = (value: any): string | undefined => {
  if (Array.isArray(value)) {
    return `[${value.map((item) => stringify(item) ?? 'null').join(',')}]`;
  }

  if (value !== null && typeof value === 'object' && !value.toJSON) {
    const parts = Object.keys(value)
      .sort()
      .map((k) => [k, stringify(value[k])])
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => `${JSON.stringify(k)}:${v}`);

    return `{${parts.join(',')}}`;
  }

  return JSON.stringify(value);
};

// Identifies the data of a query: its name and variables. A query without
// variables is identified by its name.
export default function getRequestKey(
  name: string,
  variables?: Variables,
): string {
  const args = variables ? stringify(variables) : '{}';

  return args === '{}' ? name : `${name}(${args})`;
}
