import tseslint from 'typescript-eslint';
export default tseslint.config(...tseslint.configs.recommended, {
  files: ['packages/vgc-core/src/**/*.ts'],
  rules: {
    'no-restricted-globals': ['error', 'window', 'document', 'fetch', 'process', 'setTimeout', 'setInterval', 'require', 'Buffer',
      'Date', 'performance', 'queueMicrotask', 'setImmediate'],
    'no-restricted-properties': ['error', {object: 'Math', property: 'random', message: 'The core is deterministic: no Math.random.'}],
    'no-restricted-imports': ['error', {patterns: ['fs', 'node:*', 'path']}],
    '@typescript-eslint/no-explicit-any': 'off',
  },
}, {
  files: ['packages/vgc-core/src/turn/**/*.ts'],
  rules: {'no-console': 'error'},
}, {
  // The tools keep the recommended rules only: they may read files, the network and the clock.
  files: ['tools/**/*.ts'],
  rules: {'@typescript-eslint/no-explicit-any': 'off'},
});
