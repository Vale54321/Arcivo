import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DocumentPage, FilteredDocument } from '$lib/api';
import { DocumentListState } from './document-list.svelte';

const { getDocumentPage, getTagCounts } = vi.hoisted(() => ({
	getDocumentPage: vi.fn(),
	getTagCounts: vi.fn(async (_filter: unknown) => ({ tags: [], untagged: 0 }))
}));
vi.mock('$lib/api', () => ({ api: { getDocumentPage, getTagCounts } }));

const page = (ids: string[], nextCursor: string | null = null, total = ids.length) =>
	({ items: ids.map((id) => ({ id }) as FilteredDocument), total, nextCursor }) as DocumentPage;

describe(DocumentListState.name, () => {
	let list: DocumentListState;
	const ids = () => list.docs.map(({ id }) => id);

	beforeEach(() => {
		getDocumentPage.mockReset();
		list = new DocumentListState();
	});

	it('ignores the answer to an older filter', async () => {
		let answerFirst: (answer: DocumentPage) => void = () => {};
		getDocumentPage.mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve)));
		getDocumentPage.mockResolvedValueOnce(page(['new']));

		const first = list.show({ q: 'a' });
		await list.show({ q: 'ab' });
		answerFirst(page(['old']));
		await first;

		expect(ids()).toEqual(['new']);
		expect(list.loading).toBe(false);
	});

	it('keeps a preview that became ready while the documents were loading', async () => {
		let answer: (answer: DocumentPage) => void = () => {};
		getDocumentPage.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));

		const loading = list.show({});
		list.markThumbnailReady('1');
		answer(page(['1', '2']));
		await loading;

		expect(list.docs.map(({ hasThumbnail }) => Boolean(hasThumbnail))).toEqual([true, false]);
	});

	it('keeps a result that arrived while the documents were loading', async () => {
		let answer: (answer: DocumentPage) => void = () => {};
		getDocumentPage.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
		const loading = list.show({});
		list.markProcessed('1', { processingState: 'failed', failedSteps: ['text'] });
		const outdated = page(['1']);
		outdated.items[0].processingState = 'processing';
		answer(outdated);
		await loading;
		expect(list.docs[0]).toMatchObject({ processingState: 'failed', failedSteps: ['text'] });

		list.markProcessing('1');
		expect(list.docs[0]).toMatchObject({ processingState: 'processing', failedSteps: [] });

		// A later answer knows more than the old result.
		getDocumentPage.mockResolvedValueOnce(outdated);
		await list.reload();
		expect(list.docs[0].processingState).toBe('processing');
	});

	it('appends pages without repeating a document', async () => {
		getDocumentPage.mockResolvedValueOnce(page(['1', '2'], '2', 3));
		getDocumentPage.mockResolvedValueOnce({ ...page(['2', '3']), total: null });

		await list.show({});
		await list.loadMore();

		expect(getDocumentPage).toHaveBeenLastCalledWith({}, { cursor: '2' });
		expect(ids()).toEqual(['1', '2', '3']);
		expect(list.total).toBe(3);
		expect(list.hasMore).toBe(false);
	});

	it('keeps length and position when the same filter is shown again', async () => {
		const shown = Array.from({ length: 70 }, (_, index) => String(index));
		getDocumentPage.mockResolvedValue(page(shown, '69', 90));
		await list.show({ q: 'a' });
		list.scrollTop = 500;

		const reload = list.show({ q: 'a' });
		expect(list.loading).toBe(false);
		await reload;
		expect(getDocumentPage).toHaveBeenLastCalledWith({ q: 'a' }, { limit: 70 });
		expect(list.scrollTop).toBe(500);

		await list.show({ q: 'b' });
		expect(getDocumentPage).toHaveBeenLastCalledWith({ q: 'b' }, {});
		expect(list.scrollTop).toBe(0);
	});

	it('loads a whole page again when only a few documents are shown', async () => {
		getDocumentPage.mockResolvedValueOnce(page(['1']));
		await list.show({});
		getDocumentPage.mockResolvedValueOnce(page(['3', '2', '1']));

		await list.reload();

		expect(getDocumentPage).toHaveBeenLastCalledWith({}, {});
		expect(ids()).toEqual(['3', '2', '1']);
	});

	it('continues after a document that still exists when the last one is deleted', async () => {
		getDocumentPage.mockResolvedValue(page(['1', '2'], '2', 9));
		await list.show({});

		list.remove('2');
		await list.loadMore();

		expect(getDocumentPage).toHaveBeenLastCalledWith({}, { cursor: '1' });
		expect(list.total).toBe(8);
	});

	it('keeps the documents when loading fails', async () => {
		getDocumentPage.mockResolvedValueOnce(page(['1'], '1', 2));
		await list.show({});
		getDocumentPage.mockRejectedValue(new Error('offline'));

		await list.loadMore();
		expect(list.loadMoreFailed).toBe(true);
		await list.reload();
		expect(list.failed).toBe(true);
		expect(ids()).toEqual(['1']);
	});
});
