import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

export default tseslint.config({ ignores: ['dist/**', 'node_modules/**'] }, ...tseslint.configs.recommended, prettier, {
  files: ['src/**/*.ts'],
  rules: {
    // 项目约定：strict 模式下不使用 any；未使用变量只提示，允许 _ 前缀占位
    '@typescript-eslint/no-explicit-any': 'error',
    '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
  },
});
