import Link from './Link';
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

const removeDuplicateLinks = (currentRefs: any[], items: any[]) =>
  currentRefs.filter((refLink) => !items.some((link) => refLink.equals(link)));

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
    const filteredLinks = removeDuplicateLinks(this.items, items);

    this.items = [...items, ...filteredLinks];

    return this;
  }

  syncAppend(values: Instances<Type>) {
    const items = convertToLinks(values);
    const filteredLinks = removeDuplicateLinks(this.items, items);

    this.items = [...filteredLinks, ...items];

    return this;
  }

  detach(values: Instances<Type>) {
    const items = convertToLinks(values);
    this.items = removeDuplicateLinks(this.items, items);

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
