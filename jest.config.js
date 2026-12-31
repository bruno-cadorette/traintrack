module.exports = {
  preset: 'jest-expo',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  testPathIgnorePatterns: ['/node_modules/', '/dist/', '/.claude/', '<rootDir>/specular/'],
  modulePathIgnorePatterns: ['<rootDir>/.claude/', '<rootDir>/specular/'],
};
