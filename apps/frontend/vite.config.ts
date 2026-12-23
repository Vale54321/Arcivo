import tailwindcss from '@tailwindcss/vite';
import { sveltekit } from '@sveltejs/kit/vite';
import { svelteTesting } from '@testing-library/svelte/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [tailwindcss(), sveltekit(), svelteTesting()],
	server: {
		// Page and API need the same address, like in production. Otherwise the
		// browser does not keep the session cookie.
		proxy: { '/api': process.env.API_PROXY_TARGET ?? 'http://localhost:3000' }
	},
	test: {
		environment: 'jsdom',
		deps: {
			optimizer: {
				client: {
					enabled: true,
					// Bundles the icons once. Otherwise every test file compiles all of
					// them. Svelte must be in the same bundle, so that it exists only once.
					include: [
						'@lucide/svelte',
						'svelte',
						'svelte/internal/client',
						'svelte/internal/flags/legacy',
						'svelte/reactivity',
						'svelte/store',
						'svelte/transition'
					]
				}
			}
		}
	}
});
