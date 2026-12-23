import { describe, expect, it } from 'vitest';
import type { Tag } from '$lib/api';
import { suggestDates, suggestTags } from './metadata-suggestions';

describe('suggestDates', () => {
	it.each([
		['Rechnung vom 03.08.2026', ['2026-08-03']],
		['München, 3. März 2026', ['2026-03-03']],
		['München, den 24.Dezember 2026', ['2026-12-24']],
		['Datum: 2026-08-03', ['2026-08-03']],
		['01.02.2026 bis 28.02.2026, erstellt am 1.2.2026', ['2026-02-01', '2026-02-28']],
		['30.02.2026 und 12.13.2026', []],
		['Version 1.2.20261 und Konto 12026-08-031', []],
		['', []]
	])('finds the dates in "%s"', (text, dates) => {
		expect(suggestDates(text)).toEqual(dates);
	});

	it('returns only the first dates', () => {
		expect(suggestDates('01.01.2026 02.01.2026 03.01.2026 04.01.2026')).toHaveLength(3);
	});
});

describe('suggestTags', () => {
	const tag = (name: string): Tag => ({
		id: name,
		name,
		color: 'blue',
		description: null,
		documentCount: 0
	});

	it('finds tags that are whole words in the text', () => {
		const tags = ['Strom', 'Müller', 'C++', 'Auto', 'an'].map(tag);
		const text = 'STROM an müller. Kurs in C++ mit Automatik.';

		expect(suggestTags(text, tags).map(({ name }) => name)).toEqual(['Strom', 'Müller', 'C++']);
	});
});
