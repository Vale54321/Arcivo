import type { SettingKey, SettingState } from '@arcivo/api-contracts';
import { describe, expect, it } from 'vitest';
import { findChanges, findInvalid, readProblems, toDrafts } from './setting-drafts';

const states = {
	'auth.sessionDays': { value: 7, isSet: true, source: 'default' },
	'auth.oidc.clientSecret': { value: null, isSet: true, source: 'saved' }
} as Record<SettingKey, SettingState>;
const keys: SettingKey[] = ['auth.sessionDays', 'auth.oidc.clientSecret'];

describe('setting drafts', () => {
	it('does not change anything without input, also not a hidden secret', () => {
		expect(findChanges(toDrafts(keys, states), states)).toEqual({});
	});

	it('only sends what was changed', () => {
		const drafts = { ...toDrafts(keys, states), 'auth.oidc.clientSecret': 'new' };
		expect(findChanges(drafts, states)).toEqual({ 'auth.oidc.clientSecret': 'new' });
	});

	it('reports an empty number as invalid', () => {
		const changes = findChanges({ 'auth.sessionDays': null }, states);
		expect(findInvalid(changes)).toEqual({ 'auth.sessionDays': 'invalid' });
	});

	it('reads the rejected settings from an error of the server', () => {
		const settings = { 'general.publicUrl': 'required' };
		expect(readProblems({ message: 'Invalid settings', settings })).toEqual(settings);
		expect(readProblems({ message: 'Something else' })).toBeNull();
	});
});
