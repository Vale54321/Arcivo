import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { tick } from 'svelte';
import { get } from 'svelte/store';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { goto } from '$app/navigation';
import { api, ApiError, type SearchResult } from '$lib/api';
import { documentViewer } from '$lib/stores';
import { setUrl } from '$lib/testing/app-state.svelte';
import { createDeferred, createDocument } from '$lib/testing/fixtures';
import SearchModal from './SearchModal.svelte';

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$app/state', () => import('$lib/testing/app-state.svelte'));

const id = (digit: number) => `${digit}1111111-1111-4111-8111-111111111111`;
const contentMatch: SearchResult = {
	...createDocument({ id: id(1), name: 'Brief.pdf' }),
	matchType: 'content'
};
const nameMatch: SearchResult = {
	...createDocument({ id: id(2), name: 'Miete (2026).pdf' }),
	matchType: 'filename'
};

describe('SearchModal', () => {
	const searchDocuments = vi.spyOn(api, 'searchDocuments');
	const field = () => screen.getByPlaceholderText('Dokument suchen…');
	const names = () =>
		screen.queryAllByRole('listitem').map((item) => item.textContent?.match(/\S.*?\.pdf/)?.[0]);

	async function openAndType(text: string) {
		await userEvent.keyboard('{Control>}k{/Control}');
		await userEvent.type(field(), text);
	}

	beforeEach(() => {
		vi.mocked(goto).mockReset();
		searchDocuments.mockReset().mockResolvedValue([contentMatch, nameMatch]);
		localStorage.clear();
		documentViewer.set(null);
		setUrl('/');
		render(SearchModal);
	});

	it('opens with Ctrl+K, takes the focus and closes with Escape', async () => {
		expect(screen.queryByRole('dialog')).toBeNull();

		await userEvent.keyboard('{Control>}k{/Control}');
		await vi.waitFor(() => expect(document.activeElement).toBe(field()));

		await userEvent.keyboard('{Escape}');
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	it('searches once after typing and shows matching names first', async () => {
		await openAndType('miete');

		await vi.waitFor(() => expect(names()).toEqual(['Miete (2026).pdf', 'Brief.pdf']));
		expect(searchDocuments.mock.calls).toEqual([['miete']]);
		expect(screen.getAllByText('Inhalt')).toHaveLength(1);
	});

	it('ignores a slow answer to an older search', async () => {
		const slow = createDeferred<SearchResult[]>();
		searchDocuments.mockReturnValueOnce(slow.promise).mockResolvedValueOnce([nameMatch]);
		await openAndType('brief');
		await vi.waitFor(() => expect(searchDocuments).toHaveBeenCalledTimes(1));

		await userEvent.clear(field());
		await userEvent.type(field(), 'miete');
		await vi.waitFor(() => expect(names()).toEqual(['Miete (2026).pdf']));
		slow.resolve([contentMatch]);
		await slow.promise;
		await tick();

		expect(names()).toEqual(['Miete (2026).pdf']);
	});

	it('ignores a late error of an older search', async () => {
		const slow = createDeferred<SearchResult[]>();
		searchDocuments.mockReturnValueOnce(slow.promise).mockResolvedValueOnce([nameMatch]);
		await openAndType('brief');
		await vi.waitFor(() => expect(searchDocuments).toHaveBeenCalledTimes(1));

		await userEvent.clear(field());
		await userEvent.type(field(), 'miete');
		await vi.waitFor(() => expect(names()).toHaveLength(1));
		slow.reject(new ApiError(500, 'Kaputt'));
		await slow.promise.catch(() => undefined);
		await tick();

		expect(screen.queryByText('Fehler 500: Kaputt')).toBeNull();
		expect(names()).toEqual(['Miete (2026).pdf']);
	});

	it('marks the search term in the name, also with special characters', async () => {
		await openAndType('(2026)');

		const mark = await screen.findByText('(2026)');
		expect(mark.className).toContain('font-semibold');
	});

	it('opens the document chosen with the keyboard and remembers it', async () => {
		await openAndType('miete');
		await vi.waitFor(() => expect(names()).toHaveLength(2));

		await userEvent.keyboard('{ArrowDown}{Enter}');

		expect(get(documentViewer)).toEqual({ doc: contentMatch, searchQuery: 'miete' });
		expect(goto).toHaveBeenCalledWith(`/documents/${contentMatch.id}/`);
		expect(screen.queryByRole('dialog')).toBeNull();

		await userEvent.keyboard('{Control>}k{/Control}');
		expect(screen.getByText('Zuletzt geöffnet')).toBeTruthy();
		expect(names()).toEqual(['Brief.pdf']);
	});

	it('does not search inside of a document that only matches by name', async () => {
		await openAndType('miete');
		await vi.waitFor(() => expect(names()).toHaveLength(2));

		// The arrow keys go around in a circle.
		await userEvent.keyboard('{ArrowUp}{ArrowUp}{Enter}');

		expect(get(documentViewer)).toEqual({ doc: nameMatch, searchQuery: undefined });
	});

	it('keeps the filter of the document list behind an opened document', async () => {
		setUrl('/documents/?types=pdf');
		await openAndType('miete');
		await vi.waitFor(() => expect(names()).toHaveLength(2));

		await userEvent.keyboard('{Enter}');

		expect(goto).toHaveBeenCalledWith(`/documents/${nameMatch.id}/?types=pdf`);
	});

	it('shows all matches in the document list', async () => {
		await openAndType('miete');
		await vi.waitFor(() => expect(names()).toHaveLength(2));

		await userEvent.click(screen.getByRole('button', { name: /^Alle Treffer/ }));

		expect(goto).toHaveBeenCalledWith('/documents/?q=miete');
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	it('remembers the last five documents without duplicates', async () => {
		const recent = [1, 2, 3, 4, 5].map((digit) => createDocument({ id: id(digit) }));
		localStorage.setItem('arcivo:recent', JSON.stringify(recent));
		searchDocuments.mockResolvedValue([
			{ ...createDocument({ id: id(6) }), matchType: 'filename' }
		]);
		const storedIds = () =>
			(JSON.parse(localStorage.getItem('arcivo:recent')!) as SearchResult[]).map((doc) => doc.id);

		await openAndType('rechnung');
		await vi.waitFor(() => expect(names()).toHaveLength(1));
		await userEvent.keyboard('{Enter}');
		expect(storedIds()).toEqual([6, 1, 2, 3, 4].map(id));

		await userEvent.keyboard('{Control>}k{/Control}{ArrowDown}{ArrowDown}{Enter}');
		expect(storedIds()).toEqual([2, 6, 1, 3, 4].map(id));
	});

	it('ignores damaged recent documents', async () => {
		localStorage.setItem('arcivo:recent', '[{"id":1}]');

		await userEvent.keyboard('{Control>}k{/Control}');

		expect(screen.getByText('Tippe um Dokumente zu durchsuchen…')).toBeTruthy();
	});

	it('says that there are no results and passes the term to the document list', async () => {
		searchDocuments.mockRejectedValue(new ApiError(404, 'No documents found'));
		await openAndType('xyz');

		expect(await screen.findByText('Keine Ergebnisse für „xyz"')).toBeTruthy();
		await userEvent.keyboard('{Enter}');

		expect(goto).toHaveBeenCalledWith('/documents/?q=xyz');
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	it.each([
		[new ApiError(500, 'Kaputt'), 'Fehler 500: Kaputt'],
		[new TypeError('network error'), 'Die Suche ist derzeit nicht verfügbar.']
	])('shows an error', async (cause, message) => {
		searchDocuments.mockRejectedValue(cause);

		await openAndType('miete');

		expect(await screen.findByText(message)).toBeTruthy();
	});
});
