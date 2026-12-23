import adapter from '@sveltejs/adapter-static';
import path from 'node:path';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	kit: {
		alias: {
			'@arcivo/api-contracts': path.resolve('../../libs/api-contracts/src/index.ts'),
			'@arcivo/ui-components': path.resolve('../../libs/ui-components/src/index.ts')
		},
		adapter: adapter({
			pages: 'build',
			assets: 'build',
			fallback: 'index.html',
			precompress: false,
			strict: true
		})
	}
};

export default config;
