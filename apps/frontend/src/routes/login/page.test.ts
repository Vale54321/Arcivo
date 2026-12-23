import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { goto } from '$app/navigation';
import { api, ApiError } from '$lib/api';
import { getAccessToken, setAccessToken } from '$lib/auth';
import LoginPage from './+page.svelte';

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));

describe('login page', () => {
	const login = vi.spyOn(api, 'login');

	async function signIn() {
		await userEvent.type(screen.getByLabelText(/E-Mail-Adresse/), 'ada@example.com');
		await userEvent.type(screen.getByLabelText(/Passwort/), 'geheim 123');
		await userEvent.click(screen.getByRole('button', { name: 'Anmelden' }));
	}

	beforeEach(() => {
		vi.resetAllMocks();
		localStorage.clear();
	});

	it('signs in and opens the documents', async () => {
		login.mockResolvedValue({ accessToken: 'token' });
		render(LoginPage);

		await signIn();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/', { replaceState: true }));
		expect(login).toHaveBeenCalledWith('ada@example.com', 'geheim 123');
		expect(getAccessToken()).toBe('token');
	});

	it.each([
		[new ApiError(401, 'Unauthorized'), 'E-Mail-Adresse oder Passwort ist falsch.'],
		[
			new ApiError(429, 'Too many', { retryAfterSeconds: 60 }),
			'Zu viele Anmeldeversuche. Bitte versuche es in 1 Minute erneut.'
		],
		[
			new ApiError(429, 'Too many', { retryAfterSeconds: 61 }),
			'Zu viele Anmeldeversuche. Bitte versuche es in 2 Minuten erneut.'
		],
		[new ApiError(429, 'Too many'), 'Zu viele Anmeldeversuche. Bitte versuche es später erneut.'],
		[new ApiError(500, 'Kaputt'), 'Kaputt'],
		[new TypeError('network error'), 'Die Anmeldung ist derzeit nicht verfügbar.']
	])('explains the error "%s"', async (cause, message) => {
		login.mockRejectedValue(cause);
		render(LoginPage);

		await signIn();

		expect((await screen.findByRole('alert')).textContent?.trim()).toBe(message);
		expect(goto).not.toHaveBeenCalled();
		expect(getAccessToken()).toBeNull();
	});

	it('skips the login for signed in users', () => {
		setAccessToken('token');

		render(LoginPage);

		expect(goto).toHaveBeenCalledWith('/', { replaceState: true });
	});
});
