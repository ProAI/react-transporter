import useDispatcher from './useDispatcher';
import type {
  DocumentData,
  QueryRequestData,
  RequestDispatch,
  RequestOptions,
  RequestState,
  TypedDocumentNode,
} from './types';

export default function useQuery<Data extends DocumentData = QueryRequestData>(
  query: TypedDocumentNode<Data>,
  options?: RequestOptions<Data>,
): RequestState & { dispatch: RequestDispatch<Data> } {
  const [dispatch, state] = useDispatcher();

  return {
    ...state,
    dispatch(dispatchOptions) {
      return dispatch(query, {
        ...options,
        ...dispatchOptions,
      });
    },
  };
}
