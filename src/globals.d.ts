// react-native is not a dependency: it is aliased to react-native-web or a stub
// on the web, so Platform can be missing.
declare module 'react-native' {
  export const Platform: { OS: string } | undefined;
}

declare const __webpack_modules__: Record<string, unknown> | undefined;
