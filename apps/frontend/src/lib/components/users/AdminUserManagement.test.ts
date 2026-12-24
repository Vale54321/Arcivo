import { render, screen, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, type User } from '$lib/api';
import { createDeferred, createUser } from '$lib/testing/fixtures';
import AdminUserManagement from './AdminUserManagement.svelte';

const ada = createUser();
const grace = createUser({
	id: '33333333-3333-4333-8333-333333333333',
	email: 'grace@example.com',
	displayName: 'Grace Hopper'
});

describe('AdminUserManagement', () => {
	const getUsers = vi.spyOn(api, 'getUsers');
	const getLoginOptions = vi.spyOn(api, 'getLoginOptions');
	const createUserRequest = vi.spyOn(api, 'createUser');
	const updateUser = vi.spyOn(api, 'updateUser');
	const resetUserPassword = vi.spyOn(api, 'resetUserPassword');

	const click = async (name: string) =>
		userEvent.click(await screen.findByRole('button', { name }));
	const dialog = (name: string) => within(screen.getByRole('dialog', { name }));

	async function fill(label: RegExp, value: string) {
		await userEvent.clear(screen.getByLabelText(label));
		await userEvent.type(screen.getByLabelText(label), value);
	}

	async function openEditor(user: User) {
		await screen.findByText(user.displayName);
		const index = [ada, grace].indexOf(user);
		await userEvent.click(screen.getAllByRole('button', { name: 'Bearbeiten' })[index]);
	}

	beforeEach(() => {
		vi.resetAllMocks();
		getUsers.mockResolvedValue([ada, grace]);
		getLoginOptions.mockResolvedValue({
			passwordLoginEnabled: true,
			redirectProviders: [{ id: 'oidc', name: 'Pocket ID' }]
		});
	});

	it('lists the users', async () => {
		render(AdminUserManagement);

		expect(await screen.findByText('ada@example.com')).toBeTruthy();
		expect(screen.getByText('grace@example.com')).toBeTruthy();
	});

	describe('login tags', () => {
		const tags = async () =>
			within(await screen.findByRole('list', { name: 'Anmeldung' }))
				.getAllByRole('listitem')
				.map((item) => item.textContent?.trim());

		it.each([
			[true, [], ['Lokal']],
			[false, ['oidc'], ['Pocket ID']],
			[true, ['oidc'], ['Lokal', 'Pocket ID']]
		])('password %s, providers %j', async (hasPassword, identityProviders, expected) => {
			getUsers.mockResolvedValue([createUser({ hasPassword, identityProviders })]);

			render(AdminUserManagement);

			expect(await tags()).toEqual(expected);
		});

		it('still lists the users when the provider names cannot be loaded', async () => {
			getLoginOptions.mockRejectedValue(new TypeError('network error'));
			getUsers.mockResolvedValue([createUser({ identityProviders: ['oidc'] })]);

			render(AdminUserManagement);

			expect(await tags()).toEqual(['Lokal', 'OIDC']);
		});
	});

	it.each([
		[new ApiError(403, 'Kein Zugriff'), 'Kein Zugriff'],
		[new TypeError('network error'), 'Benutzer konnten nicht geladen werden.']
	])('says why the users could not be loaded', async (cause, message) => {
		getUsers.mockRejectedValue(cause);

		render(AdminUserManagement);

		expect((await screen.findByRole('alert')).textContent).toBe(message);
	});

	describe('creating a user', () => {
		const submit = () =>
			userEvent.click(
				dialog('Benutzer erstellen').getByRole('button', { name: 'Benutzer erstellen' })
			);

		beforeEach(async () => {
			getUsers.mockResolvedValue([ada]);
			render(AdminUserManagement);
			await click('Benutzer hinzufügen');
			await fill(/Anzeigename/, ' Grace Hopper ');
			await fill(/E-Mail-Adresse/, 'grace@example.com');
			await fill(/Initiales Passwort/, ' geheim 123 ');
		});

		it('adds the user to the list', async () => {
			createUserRequest.mockResolvedValue(grace);

			await submit();

			expect((await screen.findByRole('status')).textContent).toBe('Grace Hopper wurde erstellt.');
			// Spaces can be part of a password.
			expect(createUserRequest).toHaveBeenCalledWith({
				displayName: 'Grace Hopper',
				email: 'grace@example.com',
				password: ' geheim 123 '
			});
			expect(screen.queryByRole('dialog')).toBeNull();
			expect(screen.getByText('grace@example.com')).toBeTruthy();
		});

		it('keeps the input after an error', async () => {
			createUserRequest.mockRejectedValue(new ApiError(409, 'E-Mail vergeben'));

			await submit();

			const form = dialog('Benutzer erstellen');
			expect((await form.findByRole('alert')).textContent?.trim()).toBe('E-Mail vergeben');
			expect(form.getByLabelText<HTMLInputElement>(/E-Mail-Adresse/).value).toBe(
				'grace@example.com'
			);
		});

		it('forgets the input when it is cancelled', async () => {
			await click('Abbrechen');
			await click('Benutzer hinzufügen');

			for (const label of [/Anzeigename/, /E-Mail-Adresse/, /Initiales Passwort/]) {
				expect(screen.getByLabelText<HTMLInputElement>(label).value).toBe('');
			}
			expect(createUserRequest).not.toHaveBeenCalled();
		});
	});

	describe('editing a user', () => {
		beforeEach(async () => {
			render(AdminUserManagement);
			await openEditor(grace);
		});

		it('saves the changes of the right user', async () => {
			updateUser.mockResolvedValue({ ...grace, displayName: 'Admiral Hopper' });
			expect(screen.getByLabelText<HTMLInputElement>(/E-Mail-Adresse/).value).toBe(grace.email);

			await fill(/Anzeigename/, 'Admiral Hopper');
			await click('Speichern');

			expect((await screen.findByRole('status')).textContent).toBe(
				'Admiral Hopper wurde gespeichert.'
			);
			expect(updateUser).toHaveBeenCalledWith(grace.id, {
				displayName: 'Admiral Hopper',
				email: grace.email
			});
			expect(screen.queryByText('Grace Hopper')).toBeNull();
			expect(screen.getByText('Ada Lovelace')).toBeTruthy();
		});

		it('stays open after an error', async () => {
			updateUser.mockRejectedValue(new TypeError('network error'));

			await click('Speichern');

			const alert = await dialog('Benutzer bearbeiten').findByRole('alert');
			expect(alert.textContent?.trim()).toBe('Benutzer konnte nicht gespeichert werden.');
		});

		it('resets the password without saving the other fields', async () => {
			resetUserPassword.mockResolvedValue();

			await fill(/Neues Passwort/, 'neues-passwort');
			await click('Passwort zurücksetzen');

			const form = dialog('Benutzer bearbeiten');
			expect((await form.findByRole('status')).textContent?.trim()).toBe(
				'Passwort wurde zurückgesetzt.'
			);
			expect(resetUserPassword).toHaveBeenCalledWith(grace.id, { password: 'neues-passwort' });
			expect(updateUser).not.toHaveBeenCalled();
			expect(form.getByLabelText<HTMLInputElement>(/Neues Passwort/).value).toBe('');
		});

		it('cannot be closed while it is saving', async () => {
			const saving = createDeferred<User>();
			updateUser.mockReturnValue(saving.promise);
			await click('Speichern');

			await userEvent.keyboard('{Escape}');
			await click('Abbrechen');
			expect(screen.getByRole('dialog')).toBeTruthy();

			saving.resolve(grace);
			await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
			expect(updateUser).toHaveBeenCalledTimes(1);
		});
	});
});
