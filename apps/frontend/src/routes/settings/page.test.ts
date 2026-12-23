import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SettingsPage from './+page.svelte';

const theme = vi.hoisted(() => ({ current: 'system', set: vi.fn() }));
vi.mock('$lib/state/theme.svelte', () => ({ getThemeContext: () => theme }));

describe('settings page', () => {
	async function choose(label: string, option: RegExp) {
		await userEvent.click(screen.getByLabelText(label));
		await userEvent.click(screen.getByRole('option', { name: option }));
	}

	beforeEach(() => {
		theme.set.mockReset();
		localStorage.clear();
	});

	it('changes the theme', async () => {
		render(SettingsPage);
		expect(screen.getByLabelText('Erscheinungsbild').textContent).toContain('System');

		await choose('Erscheinungsbild', /Dunkel/);

		expect(theme.set.mock.calls).toEqual([['dark']]);
	});

	it('remembers the view of the documents', async () => {
		const { unmount } = render(SettingsPage);
		expect(screen.getByLabelText('Standardansicht').textContent).toContain('Raster');

		await choose('Standardansicht', /Liste/);
		expect(localStorage.getItem('arcivo:viewMode')).toBe('list');

		unmount();
		render(SettingsPage);
		await vi.waitFor(() =>
			expect(screen.getByLabelText('Standardansicht').textContent).toContain('Liste')
		);
	});
});
