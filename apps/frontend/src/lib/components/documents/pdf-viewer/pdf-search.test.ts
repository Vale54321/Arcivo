import type { PDFDocumentProxy } from 'pdfjs-dist';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PdfSearchController } from './pdf-search.svelte';

function createDocument(...pages: string[]) {
	const getPage = vi.fn(async (page: number) => ({
		getTextContent: async () => ({ items: [{ str: pages[page - 1] }, { type: 'marked' }] })
	}));
	return { document: { numPages: pages.length, getPage } as unknown as PDFDocumentProxy, getPage };
}

describe(PdfSearchController.name, () => {
	const selectPage = vi.fn();
	let search: PdfSearchController;

	beforeEach(() => {
		selectPage.mockReset();
		search = new PdfSearchController(selectPage);
	});

	afterEach(() => vi.useRealTimers());

	it('finds all matches regardless of upper and lower case', async () => {
		const { document } = createDocument('Rent and rent', 'nothing', 'RENT');

		await search.run(document, ' rent ');

		expect(search.results.map(({ page, occurrence, match }) => [page, occurrence, match])).toEqual([
			[1, 0, 'Rent'],
			[1, 1, 'rent'],
			[3, 0, 'RENT']
		]);
		expect(search.results[1].before).toBe('Rent and');
		expect(search.status).toBe('1 von 3');
		expect(selectPage.mock.calls).toEqual([[1]]);
	});

	it('shortens the text around a match', async () => {
		const { document } = createDocument(`${'a'.repeat(100)} rent ${'b'.repeat(100)}`);

		await search.run(document, 'rent');

		expect(search.results[0].before).toBe(`… ${'a'.repeat(69)}`);
		expect(search.results[0].after).toBe(`${'b'.repeat(69)} …`);
	});

	it('moves through the matches in a circle', async () => {
		const { document } = createDocument('rent', 'rent');
		await search.run(document, 'rent');

		search.move(1);
		search.move(1);
		search.move(-1);

		expect(selectPage.mock.calls).toEqual([[1], [2], [1], [2]]);
		expect(search.status).toBe('2 von 2');
	});

	it('does not start a scheduled search after it was closed', async () => {
		vi.useFakeTimers();
		const { document, getPage } = createDocument('rent');
		search.input = 'rent';

		search.schedule(document);
		search.clear();
		await vi.advanceTimersByTimeAsync(1000);

		expect(getPage).not.toHaveBeenCalled();
		expect(search.query).toBe('');
	});

	it('explains why there are no matches', async () => {
		const { document } = createDocument('text');
		expect(search.status).toBe('Suchbegriff eingeben');

		await search.run(document, 'rent');
		expect(search.status).toBe('Keine Treffer');
		search.move(1);
		expect(selectPage).not.toHaveBeenCalled();

		await search.run(document, ' ');
		expect(search.status).toBe('Suchbegriff eingeben');
	});

	it('reads each page only once', async () => {
		const { document, getPage } = createDocument('rent', 'deposit');

		await search.run(document, 'rent');
		await search.run(document, 'deposit');

		expect(getPage).toHaveBeenCalledTimes(2);
	});

	it('drops the result of an older search', async () => {
		const { document } = createDocument('rent deposit deposit');

		const older = search.run(document, 'rent');
		const newer = search.run(document, 'deposit');
		await Promise.all([older, newer]);

		expect(search.query).toBe('deposit');
		expect(search.results).toHaveLength(2);
		expect(search.pending).toBe(false);
	});

	it('waits until the person stops typing', async () => {
		vi.useFakeTimers();
		const { document } = createDocument('rent');

		search.input = 're';
		search.schedule(document);
		await vi.advanceTimersByTimeAsync(200);
		search.input = 'rent';
		search.schedule(document);
		await vi.advanceTimersByTimeAsync(249);
		expect(search.query).toBe('');
		await vi.advanceTimersByTimeAsync(1);
		expect(search.query).toBe('rent');

		search.schedule(document);
		search.destroy();
		await vi.advanceTimersByTimeAsync(1_000);
		expect(search.query).toBe('');
	});
});
