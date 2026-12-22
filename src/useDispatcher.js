import { useContext, useState, useRef, useEffect } from 'react';
import TransporterContext from './TransporterContext';
import QueryRequest from './network/QueryRequest';

const PENDING = 'pending';
const FULFILLED = 'fulfilled';
const REJECTED = 'rejected';

// A dispatched query with a refetchInterval refetches while the component is
// mounted, until the next query is dispatched.
const startPolling = (instance) => {
  if (instance instanceof QueryRequest) {
    instance.startInterval();
  }
};

const stopPolling = (instance) => {
  if (instance instanceof QueryRequest) {
    instance.stopInterval();
  }
};

export default function useDispatcher() {
  const context = useContext(TransporterContext);

  if (!context) {
    throw new Error('Dispatcher hook is used outside of TransporterContext.');
  }

  const [state, setState] = useState({
    ok: null,
    loading: false,
    executed: false,
    error: null,
  });

  const mounted = useRef(false);
  const latestInstance = useRef(null);

  useEffect(() => {
    mounted.current = true;

    // React can clean up effects and set them up again, e.g. in StrictMode.
    startPolling(latestInstance.current);

    return () => {
      mounted.current = false;

      stopPolling(latestInstance.current);
    };
  }, []);

  const updateState = (instance) => {
    if (!mounted.current) {
      return;
    }

    if (latestInstance.current !== instance) {
      return;
    }

    const { status } = instance.resource;

    setState({
      ok: status === PENDING ? null : status === FULFILLED,
      loading: status === PENDING,
      executed: status === FULFILLED || status === REJECTED,
      error: status !== REJECTED ? null : instance.resource.response,
    });
  };

  const dispatch = (ast, options) => {
    const operation = ast.definitions.find(
      (def) => def.kind === 'OperationDefinition',
    )?.operation;

    if (operation !== 'query' && operation !== 'mutation') {
      throw new Error(
        'No operation found. Must be either "query" or "mutation".',
      );
    }

    const instance =
      operation === 'query'
        ? context.client.query(ast, options)
        : context.client.mutate(ast, options);

    stopPolling(latestInstance.current);
    latestInstance.current = instance;

    if (mounted.current) {
      startPolling(instance);
    }

    updateState(instance);

    // Update state and return cached selector set.
    return instance.resource.promise.then(
      () => {
        updateState(instance);
        return instance.cache.graphData.getQuery();
      },
      (error) => {
        updateState(instance);
        throw error;
      },
    );
  };

  return [dispatch, state];
}
