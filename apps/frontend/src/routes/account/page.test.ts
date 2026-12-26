import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { get } from 'svelte/store';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { goto } from '$app/navigation';
import { api, ApiError } from '$lib/api';
import { getAccessToken, setAccessToken } from '$lib/auth';
import { currentUser } from '$lib/state/current-user';
import { createUser } from '$lib/testing/fixtures';
import AccountPage from './+page.svelte';

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));

describe('account page', () => {
	const getCurrentUser = vi.spyOn(api, 'getCurrentUser');
	const updateUser = vi.spyOn(api, 'updateUser');
	const logout = vi.spyOn(api, 'logout');
	const user = createUser();
	const nameField = () => screen.findByLabelText<HTMLInputElement>(/Anzeigename/);
	const save = () => userEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));

	beforeEach(() => {
		vi.resetAllMocks();
		vi.spyOn(api, 'getUsers').mockResolvedValue([]);
		vi.spyOn(api, 'getIdentities').mockResolvedValue([]);
		vi.spyOn(api, 'getLoginOptions').mockResolvedValue({
			passwordLoginEnabled: true,
			redirectProviders: []
		});
		logout.mockResolvedValue();
		getCurrentUser.mockResolvedValue(user);
	});

	it('saves the own account and updates the name in the app', async () => {
		updateUser.mockResolvedValue({ ...user, displayName: 'Ada King' });
		render(AccountPage);

		await userEvent.clear(await nameField());
		await userEvent.type(await nameField(), ' Ada King ');
		await save();

		expect((await screen.findByRole('status')).textContent?.trim()).toBe(
			'Deine Kontodaten wurden gespeichert.'
		);
		expect(updateUser).toHaveBeenCalledWith(user.id, {
			displayName: 'Ada King',
			email: user.email
		});
		expect((await nameField()).value).toBe('Ada King');
		expect(get(currentUser)?.displayName).toBe('Ada King');
	});

	it('keeps the input when saving fails', async () => {
		updateUser.mockRejectedValue(new ApiError(409, 'E-Mail vergeben'));
		render(AccountPage);

		await userEvent.type(await nameField(), '!');
		await save();

		expect((await screen.findByRole('alert')).textContent?.trim()).toBe('E-Mail vergeben');
		expect((await nameField()).value).toBe('Ada Lovelace!');
	});

	it('says that the account could not be loaded', async () => {
		getCurrentUser.mockRejectedValue(new TypeError('network error'));

		render(AccountPage);

		expect((await screen.findByRole('alert')).textContent?.trim()).toBe(
			'Kontodaten konnten nicht geladen werden.'
		);
		expect(screen.queryByLabelText(/Anzeigename/)).toBeNull();
	});

	it.each([true, false])('shows the user management to admins only (%s)', async (isAdmin) => {
		getCurrentUser.mockResolvedValue({ ...user, isAdmin });

		render(AccountPage);
		await nameField();

		expect(screen.queryByRole('heading', { name: 'Benutzerverwaltung' }) !== null).toBe(isAdmin);
	});

	it('shows the picture of the provider until it is unlinked', async () => {
		const pictureUrl = 'https://id.example.com/ada.png';
		getCurrentUser.mockResolvedValueOnce({ ...user, pictureUrl });
		vi.spyOn(api, 'getIdentities').mockResolvedValue([
			{
				id: '44444444-4444-4444-8444-444444444444',
				provider: 'oidc',
				label: user.email,
				createdAt: user.createdAt,
				lastLoginAt: null
			}
		]);
		vi.spyOn(api, 'deleteIdentity').mockResolvedValue();
		const { container } = render(AccountPage);
		await nameField();
		expect(container.querySelector('img')?.src).toBe(pictureUrl);

		await userEvent.click(await screen.findByRole('button', { name: /^Verknüpfung mit/ }));
		await userEvent.click(screen.getByRole('button', { name: 'Entfernen' }));

		await vi.waitFor(() => expect(container.querySelector('img')).toBeNull());
		expect(get(currentUser)?.pictureUrl).toBeNull();
	});

	it('signs out', async () => {
		setAccessToken('token');
		render(AccountPage);
		await nameField();

		await userEvent.click(screen.getByRole('button', { name: 'Abmelden' }));

		expect(logout).toHaveBeenCalledTimes(1);
		expect(getAccessToken()).toBeNull();
		expect(goto).toHaveBeenCalledWith('/login', { replaceState: true });
	});

	it('stays signed in while the session on the server cannot be ended', async () => {
		logout.mockRejectedValue(new TypeError('network error'));
		setAccessToken('token');
		render(AccountPage);
		await nameField();

		await userEvent.click(screen.getByRole('button', { name: 'Abmelden' }));

		expect((await screen.findByRole('alert')).textContent).toContain('fehlgeschlagen');
		expect(getAccessToken()).toBe('token');
	});
});
