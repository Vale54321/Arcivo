import { get } from 'svelte/store';
import { beforeEach, describe, expect, it } from 'vitest';
import {
	accessToken,
	clearAccessToken,
	getAccessToken,
	renewalTime,
	setAccessToken
} from './session';

describe('session', () => {
	beforeEach(() => localStorage.clear());

	it('remembers the access token', () => {
		setAccessToken('token');

		expect(getAccessToken()).toBe('token');
		expect(get(accessToken)).toBe('token');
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

function createToken(payload: object): string {
	return `header.${btoa(JSON.stringify(payload))}.signature`;
}

describe(renewalTime.name, () => {
	it('is one minute before the end of the token, whatever the server clock says', () => {
		expect(renewalTime(createToken({ iat: 0, exp: 900 }), 5_000_000)).toBe(5_000_000 + 840_000);
	});

	it('is after half of the time for very short tokens', () => {
		expect(renewalTime(createToken({ iat: 0, exp: 60 }), 0)).toBe(30_000);
	});

	it.each(['', 'no-token', createToken({})])('is 0 for the unreadable token "%s"', (token) => {
		expect(renewalTime(token, 1000)).toBe(0);
	});
});
