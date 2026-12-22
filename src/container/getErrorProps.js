// The error component gets the props of the container, like the loading
// component, plus the error and a function to retry the container.
export default function getErrorProps(props, error, reset) {
  return { ...props, error, reset };
}
