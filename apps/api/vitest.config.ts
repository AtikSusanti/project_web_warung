import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.spec.ts', 'src/**/*.test.ts'],
    root: './',
  },
  resolve: {
    alias: {
      '@': '/src',
      '@warung/shared': '../../packages/shared/src',
    },
  },
});