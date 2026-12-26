import { render, screen } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '$lib/api';
import { setCurrentUser } from '$lib/state/current-user';
import { createUser } from '$lib/testing/fixtures';
import UsersPage from './+page.svelte';

describe('user management page', () => {
	const getUsers = vi.spyOn(api, 'getUsers');

	beforeEach(() => {
		getUsers.mockReset().mockResolvedValue([]);
		vi.spyOn(api, 'getSettings').mockRejectedValue(new TypeError('network error'));
		vi.spyOn(api, 'getLoginOptions').mockRejectedValue(new TypeError('network error'));
	});

	it('is a tab of the settings for administrators', async () => {
		setCurrentUser(createUser({ isAdmin: true }));
		render(UsersPage);

		expect(await screen.findByText('Keine Benutzer vorhanden.')).toBeTruthy();
		expect(screen.getByRole('link', { name: 'Benutzer' }).getAttribute('href')).toBe(
			'/settings/users'
		);
	});

	it('is closed to everybody else', () => {
		setCurrentUser(createUser());
		render(UsersPage);

		expect(screen.getByRole('alert').textContent).toContain('Nur Administratoren');
		expect(screen.queryByRole('link', { name: 'Benutzer' })).toBeNull();
		expect(getUsers).not.toHaveBeenCalled();
	});
});
