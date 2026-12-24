import { describe, expect, it } from 'vitest';
import type { DocumentFilter, Tag } from '$lib/api';
import { createFolder } from '$lib/testing/fixtures';
import {
	dateRangePresets,
	describeFilter,
	formatDateRange,
	fromMegabytes,
	isSameFilter,
	monthRange,
	searchedInSubfolders,
	toggled,
	toMegabytes,
	yearRange
} from './document-filter';

const tag = (id: string, name: string): Tag => ({
	id,
	name,
	color: 'blue',
	description: null,
	documentCount: 1
});
const tags = [tag('a', 'Rechnung'), tag('b', 'Wohnung')];
const labels = (filter: DocumentFilter) => describeFilter(filter, tags).map(({ label }) => label);

describe('describeFilter', () => {
	it('puts every condition into words, but not the order', () => {
		expect(
			labels({
				q: 'Strom',
				tags: ['a', 'b'],
				types: ['pdf'],
				extensions: ['.odt'],
				dateFrom: '2026-01-01',
				dateTo: '2026-12-31',
				uploadedFrom: '2026-03-14',
				maxSize: 1_572_864,
				state: 'processing',
				sort: 'size-asc'
			})
		).toEqual([
			'„Strom“',
			'Rechnung',
			'Wohnung',
			'PDF',
			'.odt',
			'Datum: 2026',
			'Hochgeladen: ab 14.3.2026',
			'Größe: bis 1,5 MB',
			'In Verarbeitung'
		]);
	});

	it('shows alternative tags as one condition', () => {
		expect(labels({ tags: ['a', 'b'], tagMode: 'any' })).toEqual(['Rechnung oder Wohnung']);
	});

	it('keeps a deleted tag visible, so that it can be removed', () => {
		const [part] = describeFilter({ tags: ['gone'] }, tags);
		expect(part.label).toBe('Unbekannter Tag');
		expect(part.without.tags).toBeUndefined();
	});

	it('removes only the chosen condition', () => {
		const filter: DocumentFilter = { q: 'Strom', tags: ['a', 'b'], sort: 'title-asc' };
		const part = describeFilter(filter, tags).find(({ label }) => label === 'Rechnung');
		expect(part?.without).toEqual({ q: 'Strom', tags: ['b'], sort: 'title-asc' });
	});
});

describe('folders in a filter', () => {
	const house = createFolder({ id: 'house', name: 'Haus' });
	const energy = createFolder({ id: 'energy', name: 'Strom', parentId: 'house' });

	it('names the folder with the folders around it', () => {
		const describeFolder = (folder: string) =>
			describeFilter({ folder }, [], [energy, house]).map(({ label }) => label);
		expect(describeFolder('energy')).toEqual(['Ordner: Haus › Strom']);
		expect(describeFolder('gone')).toEqual(['Ordner: Unbekannter Ordner']);
	});

	it('looks into the folders below only while something is searched', () => {
		expect(searchedInSubfolders({ folder: 'house', q: 'Strom' }).subfolders).toBe(true);
		expect(
			searchedInSubfolders({ folder: 'house', sort: 'title-asc', subfolders: true }).subfolders
		).toBeUndefined();
		expect(searchedInSubfolders({ q: 'Strom' }).subfolders).toBeUndefined();
	});
});

describe('date ranges', () => {
	it('names days, months and years', () => {
		expect(formatDateRange(monthRange(2028, 2))).toBe('Februar 2028');
		expect(monthRange(2028, 2).to).toBe('2028-02-29');
		expect(formatDateRange(yearRange(2026))).toBe('2026');
		expect(formatDateRange({ from: '2026-03-14', to: '2026-03-14' })).toBe('14.3.2026');
		expect(formatDateRange({ from: '2026-03-14', to: '2026-04-02' })).toBe('14.3.2026 – 2.4.2026');
		expect(formatDateRange({ to: '2026-04-02' })).toBe('bis 2.4.2026');
		expect(formatDateRange({})).toBe('');
	});

	it('offers this month, this year and last year', () => {
		expect(dateRangePresets(new Date(2026, 11, 31)).map(formatDateRange)).toEqual([
			'Dezember 2026',
			'2026',
			'2025'
		]);
	});
});

it('converts sizes and ignores text that is not a size', () => {
	expect(fromMegabytes('1,5')).toBe(1_572_864);
	expect(toMegabytes(1_572_864)).toBe('1.5');
	for (const value of ['', ' ', 'groß', '-1']) expect(fromMegabytes(value)).toBeUndefined();
});

it('compares filters by their meaning', () => {
	expect(isSameFilter({ q: 'a', sort: 'date-desc' }, { q: 'a', tags: undefined })).toBe(true);
	expect(isSameFilter({ q: 'a' }, { q: 'a', untagged: true })).toBe(false);
});

it('removes lists that become empty', () => {
	expect(toggled(['a'], 'a')).toBeUndefined();
	expect(toggled(undefined, 'a')).toEqual(['a']);
});
