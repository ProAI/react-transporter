import React, { useMemo, useSyncExternalStore } from 'react';
import TransporterContext from './TransporterContext';

function TransporterProvider({ children, client }) {
  if (!client) {
    throw new Error(
      'TransporterProvider: You must provide a Transporter instance.',
    );
  }

  const store = client.rootStore;

  // The server snapshot is the same as the client snapshot. With a different one,
  // React re-renders synchronously right after hydration, and a Suspense
  // boundary below that is still hydrating switches to its fallback.
  useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

  const value = useMemo(() => ({ client, store }), [client, store]);

  return (
    <TransporterContext.Provider value={value}>
      {children}
    </TransporterContext.Provider>
  );
}

export default TransporterProvider;
