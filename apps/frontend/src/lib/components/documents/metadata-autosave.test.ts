import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type DocumentDetails } from '$lib/api';
import { loadSavedDocument, MetadataAutosave } from './metadata-autosave.svelte';

const id = '11111111-1111-4111-8111-111111111111';

describe('MetadataAutosave', () => {
	const updateDocument = vi.spyOn(api, 'updateDocument');
	const onSaved = vi.fn();
	let autosave: MetadataAutosave;

	beforeEach(() => {
		vi.useFakeTimers();
		vi.resetAllMocks();
		updateDocument.mockResolvedValue({ id } as DocumentDetails);
		autosave = new MetadataAutosave(id, onSaved);
	});
	afterEach(() => vi.useRealTimers());

	it('sends several changes together once the person stops typing', async () => {
		autosave.changeSoon({ title: 'S' });
		await vi.advanceTimersByTimeAsync(300);
		autosave.changeSoon({ title: 'Strom' });
		autosave.changeSoon({ notes: 'Neu' });
		expect(updateDocument).not.toHaveBeenCalled();
		expect(autosave.hasUnsavedChanges).toBe(true);

		await vi.advanceTimersByTimeAsync(600);

		expect(updateDocument.mock.calls).toEqual([[id, { title: 'Strom', notes: 'Neu' }]]);
		expect(onSaved).toHaveBeenCalledOnce();
		expect(autosave.status).toBe('saved');
	});

	it('never sends two requests at the same time', async () => {
		let finishFirst!: () => void;
		updateDocument.mockImplementationOnce(
			() => new Promise((resolve) => (finishFirst = () => resolve({ id } as DocumentDetails)))
		);

		autosave.changeNow({ tagIds: ['a'] });
		autosave.changeNow({ tagIds: ['a', 'b'] });
		expect(updateDocument).toHaveBeenCalledOnce();
		finishFirst();
		await autosave.flush();

		expect(updateDocument.mock.lastCall).toEqual([id, { tagIds: ['a', 'b'] }]);
		expect(autosave.status).toBe('saved');
	});

	it('waits for a running save before the document is loaded again', async () => {
		const getDocument = vi.spyOn(api, 'getDocument').mockResolvedValue({ id } as DocumentDetails);
		let finish!: () => void;
		updateDocument.mockImplementationOnce(
			() => new Promise((resolve) => (finish = () => resolve({ id } as DocumentDetails)))
		);

		autosave.changeNow({ title: 'Strom' });
		const loading = loadSavedDocument(id);
		await vi.advanceTimersByTimeAsync(0);
		expect(getDocument).not.toHaveBeenCalled();
		finish();
		await loading;

		expect(getDocument).toHaveBeenCalledOnce();
	});

	it('keeps changes that could not be saved for the next attempt', async () => {
		updateDocument.mockRejectedValueOnce(new Error('offline'));

		autosave.changeNow({ title: 'Strom', notes: 'Alt' });
		await autosave.flush();
		expect(autosave.status).toBe('failed');
		expect(autosave.hasUnsavedChanges).toBe(true);

		autosave.changeNow({ notes: 'Neu' });
		await autosave.flush();

		expect(updateDocument.mock.lastCall).toEqual([id, { title: 'Strom', notes: 'Neu' }]);
		expect(autosave.hasUnsavedChanges).toBe(false);
	});

	it('does not send anything without changes', async () => {
		await autosave.flush();

		expect(updateDocument).not.toHaveBeenCalled();
		expect(autosave.status).toBe('idle');
	});
});
