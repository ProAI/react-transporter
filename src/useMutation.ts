import useDispatcher from './useDispatcher';
import type {
  DocumentData,
  MutationRequestData,
  RequestDispatch,
  RequestOptions,
  RequestState,
  TypedDocumentNode,
} from './types';

export default function useMutation<
  Data extends DocumentData = MutationRequestData,
>(
  mutation: TypedDocumentNode<Data>,
  options?: RequestOptions<Data>,
): RequestState & { dispatch: RequestDispatch<Data> } {
  const [dispatch, state] = useDispatcher();

  return {
    ...state,
    dispatch(dispatchOptions) {
      return dispatch(mutation, {
        ...options,
        ...dispatchOptions,
      });
    },
  };
}
