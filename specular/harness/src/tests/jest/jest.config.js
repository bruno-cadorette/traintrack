const path = require('path');

module.exports = {
  rootDir: path.resolve(__dirname, '../../..'),
  preset: 'jest-expo/android',
  testEnvironment: '<rootDir>/tests/specular/jest/environment.js',
  testMatch: ['<rootDir>/tests/specular/scenarios/*.test.ts?(x)'],
  setupFilesAfterEnv: ['<rootDir>/tests/specular/jest/setup.ts'],
  testTimeout: 240000,
};
