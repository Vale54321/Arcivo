import { browser } from '$app/environment';
import { writable } from 'svelte/store';

const ACCESS_TOKEN_KEY = 'arcivo:access-token';
const RENEW_AT_KEY = 'arcivo:access-token-renew-at';
const RECENT_DOCUMENTS_KEY = 'arcivo:recent';
const RENEWAL_MARGIN_MS = 60_000;

function readAccessToken(): string | null {
	if (!browser) return null;
	return localStorage.getItem(ACCESS_TOKEN_KEY);
}

export const accessToken = writable<string | null>(readAccessToken());

export function getAccessToken(): string | null {
	return readAccessToken();
}

export function setAccessToken(token: string): void {
	if (browser) {
		localStorage.setItem(ACCESS_TOKEN_KEY, token);
		localStorage.setItem(RENEW_AT_KEY, String(renewalTime(token, Date.now())));
	}
	accessToken.set(token);
}

/** Whether the access token should be renewed before the next request. */
export function isAccessTokenExpiring(): boolean {
	if (!browser) return false;
	const renewAt = Number(localStorage.getItem(RENEW_AT_KEY));
	return renewAt > 0 && Date.now() >= renewAt;
}

export function clearAccessToken(): void {
	if (browser) {
		localStorage.removeItem(ACCESS_TOKEN_KEY);
		localStorage.removeItem(RENEW_AT_KEY);
		localStorage.removeItem(RECENT_DOCUMENTS_KEY);
	}
	accessToken.set(null);
}

/** Another user can have logged in in this browser, for example in another tab. */
export function isOtherUser(before: string, after: string): boolean {
	const [previous, current] = [readPayload(before)?.sub, readPayload(after)?.sub];
	return Boolean(previous && current) && previous !== current;
}

/**
 * Only uses the lifetime of the token and the local clock. The clocks of the
 * browser and the server may differ, so `exp` alone would be misleading. Returns
 * 0 if the token cannot be read; it is then renewed when the server rejects it.
 */
export function renewalTime(token: string, now: number): number {
	const { iat, exp } = readPayload(token) ?? {};
	const lifetime = (Number(exp) - Number(iat)) * 1000;
	return Number.isFinite(lifetime) ? now + lifetime - Math.min(RENEWAL_MARGIN_MS, lifetime / 2) : 0;
}

/** Without checking the signature. Only the server can do that. */
function readPayload(token: string): { sub?: unknown; iat?: unknown; exp?: unknown } | null {
	try {
		return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
	} catch {
		return null;
	}
}
