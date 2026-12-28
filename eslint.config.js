const packsy = require('packsy/config-eslint');

module.exports = [
  ...packsy,
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      // The data of a query is only known at runtime.
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
  {
    files: ['test/types/**'],
    rules: {
      // The package is resolved by the paths of tsconfig.json.
      'import-x/no-unresolved': 'off',
      'import-x/no-extraneous-dependencies': 'off',
      // The tests are not executed.
      '@typescript-eslint/no-unused-expressions': 'off',
    },
  },
];
