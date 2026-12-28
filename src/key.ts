const getValue = (value: any): string | null => {
  // An argument whose variable is missing is undefined.
  if (value === null || value === undefined) {
    return null;
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => getValue(item) ?? 'null').join(',')}]`;
  }

  if (typeof value === 'object') {
    return stringifyObject(value);
  }

  return JSON.stringify(value);
};

const stringifyObject = (obj: Record<string, any>) => {
  const keys = Object.keys(obj);

  keys.sort();

  const parts = keys
    .map((k) => {
      const value = getValue(obj[k]);

      return value === null ? value : `"${k}":${value}`;
    })
    .filter((value) => value !== null);

  if (parts.length === 0) {
    return null;
  }

  return `{${parts.join(',')}}`;
};

export default function key(name: string, variables: Record<string, any>) {
  const attributes = stringifyObject(variables);

  return `${name}${attributes ? `(${attributes})` : ''}`;
}
