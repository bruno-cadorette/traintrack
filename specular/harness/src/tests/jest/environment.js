/** The React Native test environment plus `__node`: the parts of Node that jest hides or fakes. */
const ReactNativeEnv = require('@react-native/jest-preset/jest/react-native-env.js');

const nodeFetch = globalThis.fetch;
const nodeImmediate = setImmediate;

module.exports = class SpecularEnvironment extends ReactNativeEnv {
  async setup() {
    await super.setup();
    this.global.__node = {
      // The real process: SIGKILL, and TZ changes that V8 sees.
      process,
      require,
      fetch: nodeFetch,
      immediate: () => new Promise((resolve) => nodeImmediate(resolve)),
      // Real time for `ts`; the app itself runs on jest's clock.
      now: () => performance.timeOrigin + performance.now(),
    };
  }
};
