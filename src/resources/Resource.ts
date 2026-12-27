import { PENDING, FULFILLED, REJECTED } from '../constants';

type Loader<T> = () => T;

type UnwrapLoader<T> = T extends Loader<infer R> ? R : never;

class Resource<Value = any> {
  // Runs all loaders, so that they load in parallel, and suspends until all of
  // them have loaded.
  static all<T extends Loader<any>[]>(
    values: [...T],
  ): { [K in keyof T]: UnwrapLoader<T[K]> } {
    const promises: Promise<unknown>[] = [];

    const result = values.map((resolve) => {
      try {
        return resolve();
      } catch (err) {
        if (err instanceof Promise) {
          return promises.push(err);
        }

        throw err;
      }
    });

    if (promises.length > 0) {
      throw Promise.all(promises);
    }

    return result as { [K in keyof T]: UnwrapLoader<T[K]> };
  }

  promise: Promise<Value>;

  status: typeof PENDING | typeof FULFILLED | typeof REJECTED = PENDING;

  // The value or the error.
  response: any;

  constructor(createPromise: () => Promise<Value>) {
    this.promise = createPromise();

    this.promise.then(
      (res) => {
        this.status = FULFILLED;
        this.response = res;
      },
      (err) => {
        this.status = REJECTED;
        this.response = err;
      },
    );
  }

  read = (): Value => {
    switch (this.status) {
      case PENDING:
        throw this.promise;
      case REJECTED:
        throw this.response;
      default:
        return this.response;
    }
  };
}

export default Resource;
