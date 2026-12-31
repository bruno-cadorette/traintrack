const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// The flag is compiled into the code (src/content/generator.ts), which Metro's
// cache does not notice: without this, a normal build made after a traced one
// would keep printing the traces.
const traceGenerator = process.env.EXPO_PUBLIC_TRACE_GENERATOR === '1';
config.cacheVersion = `${config.cacheVersion ?? ''}:trace-generator=${traceGenerator}`;

module.exports = config;
