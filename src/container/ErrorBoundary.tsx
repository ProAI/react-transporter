import React, {
  createElement,
  type ComponentType,
  type ReactNode,
} from 'react';
import TransporterContext from '../TransporterContext';
import getErrorProps from './getErrorProps';

type ErrorBoundaryProps = {
  fallbackRender: ComponentType<any> | undefined;
  fallbackProps: object;
  onReset: () => void;
  children: ReactNode;
};

class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  { error: unknown }
> {
  static contextType = TransporterContext;

  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: unknown) {
    return { error };
  }

  render() {
    const { error } = this.state;
    const { fallbackRender, fallbackProps, onReset, children } = this.props;

    if (error) {
      return (
        fallbackRender &&
        createElement(
          fallbackRender,
          getErrorProps(fallbackProps, error, () => {
            onReset();
            this.setState({ error: null });
          }),
        )
      );
    }

    return children;
  }
}

export default ErrorBoundary;
