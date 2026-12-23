import { get } from 'svelte/store';
import { beforeEach, describe, expect, it } from 'vitest';
import { accessToken, clearAccessToken, getAccessToken, setAccessToken } from './session';

describe('session', () => {
	beforeEach(() => localStorage.clear());

	it('remembers the access token', () => {
		setAccessToken('token');

		expect(getAccessToken()).toBe('token');
		expect(get(accessToken)).toBe('token');
		expect(Object.values({ ...localStorage })).toEqual(['token']);
	});

	it('forgets the token and the recent documents, but not the settings', () => {
		setAccessToken('token');
		localStorage.setItem('arcivo:recent', '[]');
		localStorage.setItem('arcivo:theme', 'dark');

		clearAccessToken();

		expect(getAccessToken()).toBeNull();
		expect(get(accessToken)).toBeNull();
		expect(localStorage.getItem('arcivo:recent')).toBeNull();
		expect(localStorage.getItem('arcivo:theme')).toBe('dark');
	});
});
