import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/**/*.test.ts', 'games/**/*.test.ts'],
    exclude: ['games/_*/**', '**/node_modules/**', '**/dist/**'],
    environment: 'node',
  },
});
