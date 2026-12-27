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
];
