import { render, screen, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type TrashedDocument } from '$lib/api';
import { setAccessToken } from '$lib/auth';
import { createDocument } from '$lib/testing/fixtures';
import TrashPage from './+page.svelte';

const invoice: TrashedDocument = {
	...createDocument(),
	deletedAt: '2026-12-01T12:00:00.000Z',
	purgeAt: '2026-12-31T12:00:00.000Z'
};
const letter: TrashedDocument = {
	...invoice,
	id: '44444444-4444-4444-8444-444444444444',
	name: 'Brief.pdf',
	purgeAt: null
};

describe('trash page', () => {
	const getTrashedDocuments = vi.spyOn(api, 'getTrashedDocuments');
	const restoreDocument = vi.spyOn(api, 'restoreDocument');
	const deleteDocumentPermanently = vi.spyOn(api, 'deleteDocumentPermanently');
	const click = async (name: string) =>
		userEvent.click(await screen.findByRole('button', { name }));
	const names = () =>
		screen.queryAllByRole('listitem').map((item) => item.querySelector('p')?.title);

	beforeEach(() => {
		vi.resetAllMocks();
		setAccessToken('token');
		getTrashedDocuments.mockResolvedValue([invoice, letter]);
	});

	it('shows when documents are deleted for good', async () => {
		render(TrashPage);

		const [first, second] = await screen.findAllByRole('listitem');

		expect(first.textContent).toContain('Gelöscht am 1.12.2026');
		expect(first.textContent).toContain('Wird am 31.12.2026 endgültig gelöscht');
		expect(second.textContent).not.toContain('Wird am');
	});

	it('restores a document', async () => {
		restoreDocument.mockResolvedValue();
		render(TrashPage);

		await click('„Rechnung.pdf“ wiederherstellen');

		await vi.waitFor(() => expect(names()).toEqual(['Brief.pdf']));
		expect(restoreDocument).toHaveBeenCalledWith(invoice.id);
	});

	it('deletes a document only after a confirmation', async () => {
		deleteDocumentPermanently.mockResolvedValue();
		render(TrashPage);

		await click('„Brief.pdf“ endgültig löschen');
		await click('Abbrechen');
		expect(deleteDocumentPermanently).not.toHaveBeenCalled();

		await click('„Brief.pdf“ endgültig löschen');
		const dialog = within(screen.getByRole('dialog'));
		expect(dialog.getByText('„Brief.pdf“ wird unwiderruflich gelöscht.')).toBeTruthy();
		await userEvent.click(dialog.getByRole('button', { name: 'Endgültig löschen' }));

		await vi.waitFor(() => expect(names()).toEqual(['Rechnung.pdf']));
		expect(deleteDocumentPermanently.mock.calls).toEqual([[letter.id]]);
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	it('keeps a document that could not be restored or deleted', async () => {
		restoreDocument.mockRejectedValue(new Error());
		deleteDocumentPermanently.mockRejectedValue(new Error());
		render(TrashPage);

		await click('„Rechnung.pdf“ wiederherstellen');
		expect((await screen.findByRole('alert')).textContent?.trim()).toBe(
			'„Rechnung.pdf“ konnte nicht wiederhergestellt werden.'
		);

		await click('„Brief.pdf“ endgültig löschen');
		await userEvent.click(
			within(screen.getByRole('dialog')).getByRole('button', { name: 'Endgültig löschen' })
		);
		expect(await screen.findByText('„Brief.pdf“ konnte nicht gelöscht werden.')).toBeTruthy();
		expect(names()).toEqual(['Rechnung.pdf', 'Brief.pdf']);
	});

	it('can load the trash again after an error', async () => {
		getTrashedDocuments.mockRejectedValueOnce(new Error()).mockResolvedValueOnce([]);
		render(TrashPage);

		await click('Erneut versuchen');

		expect(await screen.findByText('Der Papierkorb ist leer.')).toBeTruthy();
	});
});
