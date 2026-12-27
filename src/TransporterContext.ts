import React from 'react';
import type Store from './Store';
import type Transporter from './Transporter';

export type TransporterContextValue = { client: Transporter; store: Store };

const TransporterContext = React.createContext<
  TransporterContextValue | undefined
>(undefined);

export default TransporterContext;
