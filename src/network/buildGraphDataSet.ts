import { TYPENAME, ID } from '../constants';
import GraphDataSet from './GraphDataSet';
import traverseAST from './traverseAST';
import type { Id, RequestCache, Values } from './types';

const isEqual = (left: unknown, right: unknown) =>
  JSON.stringify(left) === JSON.stringify(right);

export default function buildGraphDataSet(cache: RequestCache): GraphDataSet {
  const graphData = new GraphDataSet();

  const handleFragment = (
    name: string,
    type: string,
    id: Id,
    result: Values,
  ) => {
    const cachedResult = cache.graphData?.getFragment(name, type, id);

    // Keep cached result if there are no changes, so that we can check graphDataByRequest against
    // the result in order to determine an update.
    graphData.setFragment(
      name,
      type,
      id,
      isEqual(result, cachedResult)
        ? cachedResult
        : {
            [TYPENAME]: type,
            [ID]: id,
            ...result,
          },
    );

    return {};
  };

  const handleEntity = (type: string, id: Id, result: Values) => ({
    [TYPENAME]: type,
    [ID]: id,
    ...result,
  });

  const handleLink = (value: any) => value;

  const result = traverseAST(cache, {
    handleFragment,
    handleEntity,
    handleLink,
  });

  const cachedResult = cache.graphData?.getQuery();

  // Keep cached result if there are no changes, so that we can check graphDataByRequest against
  // the result in order to determine an update.
  graphData.setQuery(isEqual(result, cachedResult) ? cachedResult : result);

  return graphData;
}
