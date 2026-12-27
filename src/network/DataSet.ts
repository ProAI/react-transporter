import { TYPENAME, ID } from '../constants';
import type { DataSetValues, Entities, Id, Values } from './types';

const intersect = (
  left: Values | null = {},
  right: Values | null = {},
  condition: (key: string) => boolean = () => true,
) => {
  if (right === null) {
    throw new Error(
      'Key not found. This can happen if there is a deleted entity that is still in use.',
    );
  }

  // The entity has been deleted, but is there again with the new values.
  if (left === null) {
    return true;
  }

  return Object.keys(right).some(
    (key) => left[key] !== undefined && condition(key),
  );
};

const merge = (
  left: Values = {},
  right: Values = {},
  condition: ((key: string) => any) | null = null,
): Values => {
  if (!condition) return { ...left, ...right };

  const result: Values = { ...left };

  Object.entries(right).forEach(([key, value]) => {
    result[key] = left[key] === undefined ? value : condition(key);
  });

  return result;
};

const mergeValue = (key: string, left: any, right: any) => {
  // Value is not defined on right side, so keep left side.
  if (right === undefined) {
    return left;
  }

  if (
    left !== undefined &&
    left !== null &&
    right !== null &&
    typeof left !== typeof right
  ) {
    console.warn(
      `Key ${key} had value "${left}" and was updated with value of different type "${right}".`,
    );
  }

  // TODO: Merge arrays of objects by defining a key (maybe by using a graphql directive).
  if (Array.isArray(left) && Array.isArray(right)) {
    return right;
  }

  // Values are objects, so merge them.
  if (
    left !== null &&
    typeof left === 'object' &&
    right !== null &&
    typeof right === 'object'
  ) {
    return { ...left, ...right };
  }

  return right;
};

export default class DataSet {
  roots: Values;

  entities: Entities;

  constructor(data: DataSetValues = {}) {
    const { roots = {}, entities = {} } = data;

    this.roots = roots;
    this.entities = entities;
  }

  get = (type: string, id: Id): Values | null => {
    const data = this.entities[type]?.[id];

    if (!data) {
      return null;
    }

    return {
      [TYPENAME]: type,
      [ID]: id,
      ...data,
    };
  };

  getRoots = () => {
    return this.roots;
  };

  intersectWith = (data: DataSetValues) => {
    const { roots, entities } = data;

    return (
      intersect(this.roots, roots) ||
      intersect(this.entities, entities, (type) =>
        intersect(this.entities[type], entities![type], (id) => {
          const left = this.entities[type][id];
          const right = entities![type][id];

          // Deleting an entity that is already deleted changes nothing.
          if (left === null && right === null) {
            return false;
          }

          return intersect(left, right);
        }),
      )
    );
  };

  add = (data: DataSetValues) => {
    const { roots, entities } = data;

    this.roots = merge(this.roots, roots);
    this.entities = merge(this.entities, entities, (type) =>
      merge(this.entities[type], entities![type], (id) => {
        const left = this.entities[type][id];
        const right = entities![type][id];

        // Deleted entity
        if (right === null) {
          return null;
        }

        // Entity that has been deleted before
        if (left === null) {
          return right;
        }

        const result: Values = { ...left };

        Object.keys(right).forEach((key) => {
          result[key] = mergeValue(key, left[key], right[key]);
        });

        return result;
      }),
    );
  };

  merge = (data: DataSetValues) => {
    const result = new DataSet({ roots: this.roots, entities: this.entities });

    result.add(data);

    return result;
  };

  extract = () => {
    return { roots: this.roots, entities: this.entities };
  };
}
