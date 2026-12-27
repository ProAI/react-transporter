import DataSet from './DataSet';
import createRequest from './createRequest';
import applyUpdater from './applyUpdater';
import Resource from '../resources/Resource';
import MutationCache from './MutationCache';
import type Transporter from '../Transporter';
import type { RequestOptions, TypedDocumentNode } from '../types';
import type { Response } from './types';

export default class MutationRequest {
  ast: TypedDocumentNode;

  options: RequestOptions;

  resource: Resource<Response>;

  // Set when the mutation has finished.
  cache?: MutationCache;

  // Resolves when the queries have been updated with the result. Rejects if
  // that fails, but not if the mutation itself fails.
  settled: Promise<void>;

  constructor(
    client: Transporter,
    ast: TypedDocumentNode,
    options: RequestOptions = {},
  ) {
    this.ast = ast;
    this.options = options;

    const optimisticUpdate = options.optimisticUpdater
      ? client.addOptimisticUpdate(options.optimisticUpdater)
      : null;

    this.resource = new Resource(() =>
      createRequest(client, ast, options.variables),
    );

    // Handle fulfilled and rejected promise
    this.settled = this.resource.promise.then(
      (res) => {
        client.settle(optimisticUpdate, () => {
          const data = new DataSet(res.data);

          // Create cache
          this.cache = new MutationCache(this, data);

          // Do not add roots to store.
          const createUpdate = () =>
            new DataSet({ entities: res.data.entities });

          let update = createUpdate();

          try {
            update = applyUpdater(
              client,
              options.updater,
              createUpdate(),
              this.cache,
            );
          } finally {
            // If the updater throws, the response is applied without it.
            client.addUpdate(update);
          }
        });
      },
      () => {
        client.settle(optimisticUpdate);
      },
    );
  }
}
