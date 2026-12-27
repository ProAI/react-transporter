// The error component gets the props of the container, like the loading
// component, plus the error and a function to retry the container.
export default function getErrorProps<Props extends object>(
  props: Props,
  error: unknown,
  reset: () => void,
) {
  return { ...props, error, reset };
}
