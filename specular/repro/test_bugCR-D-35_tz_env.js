// The project's own jest environment, plus one function that changes the time
// zone of the running process (jest gives tests a copy of process.env, so a
// test cannot do it alone). Node re-reads TZ when it is assigned: the running
// JS engine then sees the new zone, like a phone after landing.
const path = require('path');
const root = process.env.TRAINTRACK_ROOT;
const Base = require(path.join(root, 'node_modules/@react-native/jest-preset/jest/react-native-env.js'));

module.exports = class extends Base {
  async setup() {
    await super.setup();
    this.global.setPhoneTimeZone = (zone) => {
      process.env.TZ = zone;
    };
  }
};
