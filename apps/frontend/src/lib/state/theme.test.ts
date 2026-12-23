import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setThemeContext } from './theme.svelte';

// The context only works inside of components and is not needed here.
vi.mock('svelte', async (importOriginal) => ({
	...(await importOriginal<typeof import('svelte')>()),
	setContext: vi.fn()
}));

describe('theme', () => {
	let systemIsDark: boolean;
	let notifySystemChange: () => void;
	const isDark = () => document.documentElement.classList.contains('dark');

	beforeEach(() => {
		localStorage.clear();
		document.documentElement.className = '';
		systemIsDark = false;
		vi.stubGlobal('matchMedia', () => ({
			matches: systemIsDark,
			addEventListener: (_type: string, listener: () => void) => (notifySystemChange = listener)
		}));
	});

	it('follows the system by default', () => {
		const theme = setThemeContext();
		expect(theme.current).toBe('system');
		expect(isDark()).toBe(false);

		systemIsDark = true;
		notifySystemChange();

		expect(isDark()).toBe(true);
	});

	it('remembers a chosen theme and ignores the system then', () => {
		setThemeContext().set('light');
		systemIsDark = true;

		const theme = setThemeContext();
		notifySystemChange();

		expect(theme.current).toBe('light');
		expect(isDark()).toBe(false);
	});

	it('ignores an invalid stored theme', () => {
		localStorage.setItem('arcivo:theme', 'purple');

		expect(setThemeContext().current).toBe('system');
	});

	it('switches between system, light and dark', () => {
		const theme = setThemeContext();
		const steps = [1, 2, 3].map(() => {
			theme.toggle();
			return [theme.current, isDark()];
		});

		expect(steps).toEqual([
			['light', false],
			['dark', true],
			['system', false]
		]);
	});
});
