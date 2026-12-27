import type { Id } from './types';

const getFragmentKey = (name: string, type: string, id: Id) =>
  `${name}.${type}.${id}`;

export default class GraphDataSet {
  query: any = null;

  fragments: Record<string, any> = {};

  getQuery = () => {
    return this.query;
  };

  setQuery = (data: any) => {
    this.query = data;
  };

  getFragment = (name: string, type: string, id: Id) => {
    const key = getFragmentKey(name, type, id);

    return this.fragments[key];
  };

  setFragment = (name: string, type: string, id: Id, data: any) => {
    const key = getFragmentKey(name, type, id);

    this.fragments[key] = data;
  };

  update = (graphData: GraphDataSet) => {
    let changed = false;

    if (this.query) {
      if (this.query !== graphData.query) {
        this.query = graphData.query;
        changed = true;
      }
    }

    Object.keys(this.fragments).forEach((key) => {
      if (this.fragments[key] !== graphData.fragments[key]) {
        this.fragments[key] = graphData.fragments[key];
        changed = true;
      }
    });

    return changed;
  };
}
