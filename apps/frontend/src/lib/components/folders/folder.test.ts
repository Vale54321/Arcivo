import { describe, expect, it, vi } from 'vitest';
import type { DocumentFilter } from '$lib/api';
import { findOpenFolder, onlyTag, selectedYear, withYear, type Folder } from './folder';

vi.mock('$app/environment', () => ({ browser: true }));

const home = '55555555-5555-4555-8555-555555555555';
const tax = '66666666-6666-4666-8666-666666666666';

const folder = (name: string, filter: DocumentFilter): Folder => ({
	id: name,
	name,
	filter,
	pinned: true,
	createdAt: '2026-12-24T12:00:00.000Z'
});

describe('folders', () => {
	const folders = [
		folder('Wohnung', { tags: [home], sort: 'title-asc' }),
		folder('Wohnung 2025', withYear({ tags: [home] }, 2025)),
		folder('Größte', { sort: 'size-desc' })
	];
	const open = (filter: DocumentFilter) => findOpenFolder(filter, folders)?.name;

	it('stays open with another order and in one of its years', () => {
		expect(open({ tags: [home] })).toBe('Wohnung');
		expect(open({ tags: [home], sort: 'size-asc' })).toBe('Wohnung');
		expect(open(withYear({ tags: [home] }, 2024))).toBe('Wohnung');
	});

	it('prefers the folder that is only about this year', () => {
		expect(open(withYear({ tags: [home] }, 2025))).toBe('Wohnung 2025');
	});

	it('is closed by any other condition', () => {
		expect(open({})).toBeUndefined();
		expect(open({ sort: 'title-asc' })).toBeUndefined();
		expect(open({ tags: [home], q: 'Strom' })).toBeUndefined();
		expect(open({ tags: [home], dateFrom: '2024-01-01', dateTo: '2024-06-30' })).toBeUndefined();
		expect(open(withYear({}, 2024))).toBeUndefined();
	});

	it('knows whole years', () => {
		expect(selectedYear(withYear({}, 2024))).toBe(2024);
		expect(selectedYear({ dateFrom: '2024-01-01' })).toBeUndefined();
		expect(selectedYear({ dateFrom: '2023-01-01', dateTo: '2024-12-31' })).toBeUndefined();
	});

	it('only has a tag of its own without other conditions', () => {
		expect(onlyTag(folders[0])).toBe(home);
		expect(onlyTag(folders[1])).toBeUndefined();
		expect(onlyTag(folder('Beides', { tags: [home, tax] }))).toBeUndefined();
	});
});
