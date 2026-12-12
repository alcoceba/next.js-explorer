const path = require('path');

module.exports = {
  rootDir: path.resolve(__dirname, '..'),
  testEnvironment: 'node',
  roots: ['<rootDir>/e2e'],
  testMatch: ['**/*.e2e.test.js'],
  transform: {},
  testTimeout: 30000,
  maxWorkers: 1,
  verbose: true,
};
