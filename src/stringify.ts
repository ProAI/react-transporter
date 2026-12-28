// Like JSON.stringify, but with sorted object keys, so that the order in which
// they are defined does not matter.
export default function stringify(value: any): string | undefined {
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
}
