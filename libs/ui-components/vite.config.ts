import { svelte } from '@sveltejs/vite-plugin-svelte';
import { svelteTesting } from '@testing-library/svelte/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [svelte(), svelteTesting()],
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.ts'],
    deps: {
      optimizer: {
        client: {
          enabled: true,
          // Bundles the icons once. Otherwise every test file compiles all of
          // them. Svelte must be in the same bundle, so that it exists only once.
          include: ['@lucide/svelte', 'svelte', 'svelte/internal/client'],
        },
      },
    },
  },
});
