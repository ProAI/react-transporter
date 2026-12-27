import makeKey from '../key';
import ValueCaster from './ValueCaster';
import type { Values } from './types';

export default class Record {
  original: Values | (() => Values | null);

  values: Values = {};

  constructor(original: Values | (() => Values | null) = {}) {
    this.original = original;
  }

  set(rawKey: any, resolve: any) {
    const key = Array.isArray(rawKey) ? makeKey(rawKey[0], rawKey[1]) : rawKey;

    let nextValue;

    if (typeof resolve === 'function') {
      // Lazy load values.
      if (typeof this.original === 'function') {
        this.original = this.original() || {};
      }

      const value = ValueCaster.fromNative(
        key in this.values ? this.values[key] : (this.original as Values)[key],
      );

      nextValue = resolve(value);
    } else {
      nextValue = resolve;
    }

    this.values[key] = ValueCaster.toNative(nextValue);
  }

  fill(values: Values) {
    Object.keys(values).forEach((key) => {
      this.set(key, values[key]);
    });
  }
}
