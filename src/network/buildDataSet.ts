import DataSet from './DataSet';
import traverseAST from './traverseAST';
import { REF_KEY } from '../constants';
import type { Id, RequestCache, Values } from './types';

export default function buildDataSet(cache: RequestCache): DataSet {
  const data = new DataSet();

  const handleFragment = (name: string, type: string, id: Id, value: Values) =>
    value;

  const handleEntity = (type: string, id: Id, result: Values) => {
    data.add({
      entities: {
        [type]: {
          [id]: result,
        },
      },
    });

    return [type, id];
  };

  const handleLink = (value: any) => ({
    [REF_KEY]: value,
  });

  const roots = traverseAST(cache, {
    handleFragment,
    handleEntity,
    handleLink,
    keyWithArgs: true,
  });

  data.add({ roots });

  return data;
}
