import { TYPENAME, ID } from './constants';
import type { Entity, EntityInstance, StoredEntityRef } from './types';

export default class Link<Type extends Entity = Entity> {
  private ref: StoredEntityRef<Type> | null;

  constructor(entity: EntityInstance<Type> | null = null) {
    if (entity === null) {
      this.ref = null;
    } else {
      this.ref = [entity[TYPENAME], entity[ID]];
    }
  }

  static fromNative(ref: StoredEntityRef | null): Link<any> {
    const instance = new Link();
    instance.ref = ref;

    return instance;
  }

  equals(link: Link<any>) {
    return this.ref![0] === link.ref![0] && this.ref![1] === link.ref![1];
  }

  toNative() {
    return this.ref;
  }
}
