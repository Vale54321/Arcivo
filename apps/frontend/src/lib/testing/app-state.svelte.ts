/**
 * Stands in for `$app/state`, which knows no address without a running app:
 * `vi.mock('$app/state', () => import('$lib/testing/app-state.svelte'))`.
 */
export const page = $state({ url: new URL('http://localhost/') });

export function setUrl(path: string): void {
	page.url = new URL(path, 'http://localhost');
}
