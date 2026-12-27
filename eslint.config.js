const expoConfig = require('eslint-config-expo/flat')
const { defineConfig } = require('eslint/config')
const eslintPluginPrettierRecommended = require('eslint-plugin-prettier/recommended')

module.exports = defineConfig([
  expoConfig,
  eslintPluginPrettierRecommended,
  {
    ignores: [
      'dist/*',
      'android/*',
      'ios/*',
      'expo-env.d.ts',
      '.expo/*',
      '.handoffs/**',
      '.claude-tmp/**',
      'migration/**',
    ],
  },
  {
    // Scripts run directly with Node, so they need Node globals.
    files: ['scripts/**/*.js'],
    languageOptions: {
      globals: {
        __dirname: 'readonly',
        process: 'readonly',
        console: 'readonly',
      },
    },
  },
  {
    // Jest test files use globals injected by the test runner.
    files: ['**/__tests__/**/*.{js,ts,tsx}'],
    languageOptions: {
      globals: {
        describe: 'readonly',
        it: 'readonly',
        test: 'readonly',
        expect: 'readonly',
        beforeEach: 'readonly',
        afterEach: 'readonly',
        beforeAll: 'readonly',
        afterAll: 'readonly',
        jest: 'readonly',
      },
    },
  },
])
