import resolveComponent, { type ComponentResource } from './resolveComponent';
import type { ContainerComponent } from '../types';

export type ComponentResolver = {
  resolve: () => ContainerComponent;
  resetOnError: () => void;
};

export default function createComponentResolver(
  component: unknown,
  renderer?: (component: ContainerComponent) => ContainerComponent,
): ComponentResolver {
  let resource: ComponentResource | undefined;
  let ResolvedComponent: ContainerComponent | undefined;

  return {
    resolve() {
      if (!ResolvedComponent) {
        if (!resource) {
          resource = resolveComponent(component);
        }

        const Component = resource.read();

        ResolvedComponent = renderer ? renderer(Component) : Component;
      }

      return ResolvedComponent;
    },
    resetOnError() {
      try {
        // Throws if there is no resource yet, so that it is created.
        resource!.read();
      } catch (err) {
        if (err instanceof Promise) {
          return;
        }

        resource = resolveComponent(component);
      }
    },
  };
}
