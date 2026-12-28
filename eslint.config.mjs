import tseslint from 'typescript-eslint';
export default tseslint.config(...tseslint.configs.recommended, {
  files: ['packages/vgc-core/src/**/*.ts'],
  rules: {
    'no-restricted-globals': ['error', 'window', 'document', 'fetch', 'process', 'setTimeout', 'setInterval', 'require', 'Buffer'],
    'no-restricted-imports': ['error', {patterns: ['fs', 'node:*', 'path']}],
    '@typescript-eslint/no-explicit-any': 'off',
  },
});
