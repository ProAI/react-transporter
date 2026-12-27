import buildGraphDataSet from './buildGraphDataSet';
import buildDataSet from './buildDataSet';
import type DataSet from './DataSet';
import type GraphDataSet from './GraphDataSet';
import type { RequestCache } from './types';

type Update = {
  optimistic: boolean;
  data: DataSet;
  // The data of the cache after the update.
  cache: DataSet;
};

export default class QueryCache implements RequestCache {
  request: RequestCache['request'];

  original: DataSet;

  updates: Update[] = [];

  dirty = false;

  data: DataSet;

  graphData: GraphDataSet;

  constructor(request: RequestCache['request'], original: DataSet) {
    this.request = request;

    this.original = original;
    this.data = original;

    this.graphData = buildGraphDataSet(this);
  }

  addUpdate = (data: DataSet, optimistic = false) => {
    if (!this.data.intersectWith(data)) {
      return;
    }

    this.dirty = true;

    const updatedData = this.data.merge(data);

    const update = {
      optimistic,
      data,
      cache: updatedData,
    };

    this.data = updatedData;
    this.updates = [...this.updates, update];
  };

  removeUpdate = (data: DataSet) => {
    let found = false;
    let updatedData: DataSet | undefined;
    const updates: Update[] = [];

    this.updates.forEach((update) => {
      if (update.data === data) {
        this.dirty = true;
        found = true;

        // data is data from previous update (or original data)
        const { length } = updates;
        updatedData = length > 0 ? updates[length - 1].cache : this.original;
      } else if (found) {
        // data is data from previous update (or original data) + data of update
        const { length } = updates;
        const prevData = length > 0 ? updates[length - 1].cache : this.original;
        updatedData = prevData.merge(update.data);

        updates.push({
          ...update,
          cache: updatedData,
        });
      } else {
        updates.push(update);
      }
    });

    if (updatedData) {
      this.data = updatedData;
    }
    this.updates = updates;
  };

  commit = () => {
    if (!this.dirty) {
      return;
    }

    // If the update fails, the query keeps its current data until the next
    // update, so that it does not fail on every refresh.
    this.dirty = false;

    // (Re-)build data of selectors
    this.graphData = buildGraphDataSet(this);

    // Update original data if there are no optimistic updates
    if (!this.updates.some((u) => u.optimistic)) {
      // Rebuild data set to remove data that is not part of the graph
      this.original = buildDataSet(this);
      this.data = this.original;
      this.updates = [];
    }
  };
}
