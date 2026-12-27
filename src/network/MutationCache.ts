import buildGraphDataSet from './buildGraphDataSet';
import type DataSet from './DataSet';
import type GraphDataSet from './GraphDataSet';
import type { RequestCache } from './types';

export default class MutationCache implements RequestCache {
  request: RequestCache['request'];

  data: DataSet;

  graphData: GraphDataSet;

  constructor(request: RequestCache['request'], data: DataSet) {
    this.request = request;

    this.data = data;

    this.graphData = buildGraphDataSet(this);
  }
}
