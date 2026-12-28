import Link from './Link';
import isDate from './isDate';
import stringify from './stringify';
import { TYPENAME, ID } from './constants';
import type { Entity, EntityInstance, StoredEntity } from './types';

type Instance<Type extends Entity> =
  EntityInstance<Type> | Link<Type> | StoredEntity<Type>;

type Instances<Type extends Entity> = Instance<Type> | Instance<Type>[];

const transformEntitiesToLinks = (value: any): any => {
  if (value instanceof Collection || value instanceof Link) {
    return value;
  }

  if (Array.isArray(value)) {
    return new Collection(value);
  }

  if (value === null || typeof value !== 'object') {
    return value;
  }

  // Dates are stored as strings.
  if (isDate(value)) {
    return value.toISOString();
  }

  if (ID in value && TYPENAME in value) {
    return new Link(value);
  }

  const item: Record<string, any> = {};

  Object.entries(value).forEach(([k, v]) => {
    item[k] = transformEntitiesToLinks(v);
  });

  return item;
};

const convertToLinks = (values: any): any[] => {
  const items = Array.isArray(values) ? values : [values];

  return items.map(transformEntitiesToLinks);
};

// Links are the same if they have the same typename and id. Everything else,
// e.g. an entity without an id, is the same if all of its values are.
const removeItems = (currentItems: any[], items: any[]) => {
  const keys = new Set(items.map(stringify));

  return currentItems.filter((item) => !keys.has(stringify(item)));
};

export default class Collection<Type extends Entity = Entity> {
  private items: any[];

  constructor(values: Instances<Type> = []) {
    this.items = convertToLinks(values);
  }

  static fromNative(items: any[]): Collection<any> {
    const instance = new Collection();
    instance.items = items;

    return instance;
  }

  prepend(values: Instances<Type>) {
    this.items = [...convertToLinks(values), ...this.items];

    return this;
  }

  append(values: Instances<Type>) {
    this.items = [...this.items, ...convertToLinks(values)];

    return this;
  }

  syncPrepend(values: Instances<Type>) {
    const items = convertToLinks(values);

    this.items = [...items, ...removeItems(this.items, items)];

    return this;
  }

  syncAppend(values: Instances<Type>) {
    const items = convertToLinks(values);

    this.items = [...removeItems(this.items, items), ...items];

    return this;
  }

  detach(values: Instances<Type>) {
    const items = convertToLinks(values);

    this.items = removeItems(this.items, items);

    return this;
  }

  // Entities with an id are links, entities without an id are objects.
  all(): StoredEntity<Type>[] {
    return this.items;
  }

  toNative(): any[] {
    return this.items;
  }
}
