import SyncResource from '../resources/SyncResource';
import Resource from '../resources/Resource';
import { isServer, isWeb } from '../constants';
import type { ContainerComponent } from '../types';

export type ComponentResource =
  Resource<ContainerComponent> | SyncResource<ContainerComponent>;

const isLoaded = (ctor: any) => {
  const key = ctor.resolve();

  if (typeof __webpack_modules__ !== 'undefined') {
    return !!__webpack_modules__[key];
  }

  return false;
};

const resolveDefaultImport = (module: any) =>
  module.__esModule ? module.default : module.default || module;

export default function resolveComponent(component: any): ComponentResource {
  // Handle React lazy and driveline/lazy
  if (component.payload && component.payload._result) {
    const ctor = component.payload._result;

    // React lazy or driveline/lazy without Babel transformation.
    if (typeof ctor === 'function') {
      return new Resource(() => ctor());
    }

    // Await driveline/lazy component on server and on native.
    if (isServer || !isWeb) {
      return new Resource(() => component.load().then(() => component));
    }

    // Directly resolve promise with requireSync/requireAsync on client.
    return isLoaded(ctor)
      ? new SyncResource(resolveDefaultImport(ctor.requireSync()))
      : new Resource(() =>
          ctor
            .requireAsync()
            .then((result: any) => resolveDefaultImport(result)),
        );
  }

  // Handle deprecated { name: ..., bundle: ... } syntax for lazy import
  if (component.bundle) {
    return new Resource(() =>
      component.bundle().then((result: any) => resolveDefaultImport(result)),
    );
  }

  // Not a lazy import.
  return new SyncResource(component);
}
