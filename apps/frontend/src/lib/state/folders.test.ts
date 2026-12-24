import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, type DocumentDetails, type DocumentTag } from '$lib/api';
import type { Folder } from '$lib/components/folders/folder';
import { createDeferred, createDocument } from '$lib/testing/fixtures';
import { documentList } from './document-list.svelte';
import { folders } from './folders.svelte';

const tag = (id: string): DocumentTag => ({ id, name: id, color: 'green' });
const folder: Folder = {
	id: 'folder',
	name: 'Wohnung',
	filter: { tags: ['home'] },
	pinned: true,
	createdAt: '2026-12-24T12:00:00.000Z'
};

describe('folders state', () => {
	const doc = createDocument({ tags: [tag('old')] });
	const addToFolder = vi.spyOn(api, 'addToFolder');
	const updateDocument = vi.spyOn(api, 'updateDocument');

	beforeEach(() => {
		vi.resetAllMocks();
		folders.reset();
		vi.spyOn(documentList, 'reload').mockResolvedValue();
	});

	it('takes back only the tags that it has added', async () => {
		addToFolder.mockResolvedValue({ document: doc, addedTagIds: ['home'] });
		// Somebody has added another tag in the meantime.
		vi.spyOn(api, 'getDocument').mockResolvedValue({
			...doc,
			tags: [tag('home'), tag('new'), tag('old')]
		} as DocumentDetails);
		updateDocument.mockResolvedValue(doc as DocumentDetails);

		await folders.drop(folder, doc);
		expect(folders.notice?.text).toBe('„Rechnung.pdf“ liegt jetzt in „Wohnung“.');
		await folders.notice?.undo?.();

		expect(updateDocument).toHaveBeenCalledWith(doc.id, { tagIds: ['new', 'old'] });
		expect(folders.notice).toBeNull();
	});

	it('offers no undo when nothing has changed', async () => {
		addToFolder.mockResolvedValue({ document: doc, addedTagIds: [] });

		await folders.drop(folder, doc);

		expect(folders.notice).toEqual({ text: '„Rechnung.pdf“ liegt schon in „Wohnung“.' });
	});

	it('explains why a document does not fit', async () => {
		addToFolder.mockRejectedValue(new ApiError(409, 'Conflict'));

		await folders.drop(folder, doc);

		expect(folders.notice).toEqual({
			text: '„Rechnung.pdf“ passt nicht zu den Regeln von „Wohnung“.',
			failed: true
		});
	});

	it('shows nothing of the previous user after logging out', async () => {
		const contents = createDeferred<[]>();
		const added = createDeferred<never>();
		vi.spyOn(api, 'getFolderContents').mockReturnValue(contents.promise);
		addToFolder.mockReturnValue(added.promise);
		const loading = folders.loadContents();
		const dropping = folders.drop(folder, doc);
		const { contents: before } = folders;

		folders.reset();
		const after = folders.contents;
		contents.resolve([]);
		added.reject(new ApiError(401, 'Unauthorized'));
		await Promise.all([loading, dropping]);

		expect(after).not.toBe(before);
		expect(folders.contents).toBe(after);
		expect(folders.notice).toBeNull();
	});
});
