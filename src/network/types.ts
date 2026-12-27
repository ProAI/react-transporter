import type { QueryOptions, TypedDocumentNode } from '../types';
import type DataSet from './DataSet';
import type GraphDataSet from './GraphDataSet';

// The internal data is only known at runtime, so it is loosely typed.
export type Id = string | number;

export type Values = Record<string, any>;

// Null for a deleted entity.
export type Entities = Record<string, Record<Id, Values | null>>;

export type DataSetValues = { roots?: Values; entities?: Entities };

export type Response = { data: DataSetValues };

// The common part of QueryCache and MutationCache.
export type RequestCache = {
  request: { ast: TypedDocumentNode; options: QueryOptions };
  data: DataSet;
  // Not set while the cache is created.
  graphData?: GraphDataSet;
};

export type RequestResource = {
  promise?: Promise<any>;
  status?: string;
  response?: any;
  read: () => unknown;
};
