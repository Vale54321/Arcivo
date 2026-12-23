import { fireEvent, render, screen, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { get } from 'svelte/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { goto } from '$app/navigation';
import { api, ApiError, type Document, type UploadResult } from '$lib/api';
import { clearAccessToken, setAccessToken } from '$lib/auth';
import { events, type AppEventName } from '$lib/events';
import { documentViewer, searchQuery } from '$lib/stores';
import { createDeferred, createDocument } from '$lib/testing/fixtures';
import DocumentsPage from './+page.svelte';

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));

const invoice = createDocument();
const letter = createDocument({
	id: '44444444-4444-4444-8444-444444444444',
	name: 'Brief.docx',
	mimeType: 'application/msword'
});

/** Stands in for the web worker, which jsdom does not have. */
class ChecksumWorker {
	onmessage?: (event: { data: string }) => void;
	terminate = vi.fn();
	postMessage() {
		queueMicrotask(() => this.onmessage?.({ data: 'checksum' }));
	}
}

describe('documents page', () => {
	const getDocuments = vi.spyOn(api, 'getDocuments');
	const searchDocuments = vi.spyOn(api, 'searchDocuments');
	const deleteDocument = vi.spyOn(api, 'deleteDocument');
	const uploadDocument = vi.spyOn(api, 'uploadDocument');
	const getThumbnail = vi.spyOn(api, 'getThumbnail');
	const handlers = new Map<AppEventName, (data: { documentId: string }) => void>();

	const names = () =>
		screen
			.queryAllByRole('row')
			.map((row) => within(row).queryAllByRole('cell')[1]?.textContent)
			.filter(Boolean);
	const row = (name: string) => screen.getByRole('row', { name: new RegExp(name) });
	const uploadFiles = (...files: string[]) =>
		userEvent.upload(
			document.querySelector<HTMLInputElement>('input[type=file]')!,
			files.map((name) => new File(['content'], name))
		);

	async function renderList(documents: Document[] = [invoice, letter]) {
		getDocuments.mockResolvedValue(documents);
		render(DocumentsPage);
		await vi.waitFor(() => expect(names()).toEqual(documents.map(({ name }) => name)));
	}

	beforeEach(() => {
		vi.resetAllMocks();
		vi.stubGlobal('Worker', ChecksumWorker);
		// jsdom has no animations; this one is over immediately.
		Element.prototype.animate = () => {
			const animation = { cancel() {}, onfinish: () => {} };
			queueMicrotask(() => animation.onfinish());
			return animation as unknown as Animation;
		};
		vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.spyOn(events, 'on').mockImplementation((type, handler) => {
			handlers.set(type, handler as never);
			return () => handlers.delete(type);
		});
		getThumbnail.mockReturnValue(new Promise(() => {}));
		localStorage.setItem('arcivo:viewMode', 'list');
		setAccessToken('token');
		searchQuery.set('');
		documentViewer.set(null);
	});

	afterEach(() => vi.unstubAllGlobals());

	it('asks for a login first', () => {
		clearAccessToken();

		render(DocumentsPage);

		expect(goto).toHaveBeenCalledWith('/login', { replaceState: true });
		expect(getDocuments).not.toHaveBeenCalled();
	});

	it('opens a document with a click', async () => {
		await renderList();

		await userEvent.click(row('Brief.docx'));

		expect(get(documentViewer)).toEqual({ doc: letter });
		expect(goto).toHaveBeenCalledWith(`/documents/${letter.id}/`);
	});

	it('moves a document to the trash after a confirmation', async () => {
		deleteDocument.mockResolvedValue();
		await renderList();

		await userEvent.click(within(row('Brief.docx')).getByTitle('Löschen'));
		const dialog = within(screen.getByRole('dialog'));
		expect(dialog.getByText(/Brief\.docx/)).toBeTruthy();
		expect(deleteDocument).not.toHaveBeenCalled();
		await userEvent.click(dialog.getByRole('button', { name: 'Verschieben' }));

		await vi.waitFor(() => expect(names()).toEqual(['Rechnung.pdf']));
		expect(deleteDocument.mock.calls).toEqual([[letter.id]]);
		expect(get(documentViewer)).toBeNull();
	});

	it('keeps the document when it could not be moved to the trash', async () => {
		deleteDocument.mockRejectedValue(new ApiError(500, 'Kaputt'));
		await renderList();

		await userEvent.click(within(row('Brief.docx')).getByTitle('Löschen'));
		await userEvent.click(screen.getByRole('button', { name: 'Verschieben' }));

		await vi.waitFor(() => expect(console.error).toHaveBeenCalled());
		expect(names()).toEqual(['Rechnung.pdf', 'Brief.docx']);
	});

	it('shows details from the context menu', async () => {
		vi.spyOn(api, 'getDocument').mockResolvedValue({
			...letter,
			checksum: { type: 'Buffer', data: [1, 171] },
			extension: '.docx',
			ownerId: invoice.id,
			textContent: 'Sehr geehrte Damen und Herren',
			notes: null,
			customFields: []
		});
		await renderList();

		await fireEvent.contextMenu(row('Brief.docx'));
		await userEvent.click(screen.getByRole('menuitem', { name: 'Information' }));

		const details = within(screen.getByRole('dialog', { name: 'Dokumentinformationen' }));
		await vi.waitFor(() =>
			expect(details.getByLabelText<HTMLTextAreaElement>('Textinhalt').value).toBe(
				'Sehr geehrte Damen und Herren'
			)
		);
		expect(details.getByText(/01ab$/)).toBeTruthy();
	});

	it('filters the documents and shows all of them again', async () => {
		searchDocuments.mockResolvedValue([{ ...letter, matchType: 'content' }]);
		await renderList();

		searchQuery.set('miete');
		await vi.waitFor(() => expect(names()).toEqual(['Brief.docx']));
		expect(searchDocuments).toHaveBeenCalledWith('miete');

		await userEvent.click(screen.getByRole('button', { name: 'Filter entfernen' }));
		expect(names()).toEqual(['Rechnung.pdf', 'Brief.docx']);
	});

	it('replaces the icon as soon as the thumbnail is ready', async () => {
		await renderList();
		expect(screen.queryByRole('img', { name: 'Vorschau' })).toBeNull();

		handlers.get('document.thumbnail.generated')!({ documentId: letter.id });

		expect(await within(row('Brief.docx')).findByRole('img', { name: 'Vorschau' })).toBeTruthy();
		expect(getThumbnail.mock.calls.map(([documentId]) => documentId)).toEqual([letter.id]);
	});

	describe('upload', () => {
		it('shows the progress, the new document and the state of its thumbnail', async () => {
			const upload = createDeferred<UploadResult>();
			uploadDocument.mockReturnValue(upload.promise);
			await renderList([invoice]);

			await uploadFiles('Brief.docx');
			await vi.waitFor(() => expect(uploadDocument).toHaveBeenCalled());
			const [file, options] = uploadDocument.mock.lastCall!;
			expect(file.name).toBe('Brief.docx');
			expect(options.checksum).toBe('checksum');
			options.onProgress!(42);
			expect(await screen.findByText('42%')).toBeTruthy();

			getDocuments.mockResolvedValue([letter, invoice]);
			upload.resolve({ status: 'created', id: letter.id });
			expect(await screen.findByText('"Brief.docx" erfolgreich hochgeladen!')).toBeTruthy();
			await vi.waitFor(() => expect(names()).toEqual(['Brief.docx', 'Rechnung.pdf']));
			expect(within(row('Brief.docx')).getByTitle('Vorschau wird erstellt')).toBeTruthy();

			handlers.get('document.thumbnail.failed')!({ documentId: letter.id });
			expect(
				await within(row('Brief.docx')).findByTitle('Vorschau konnte nicht erstellt werden')
			).toBeTruthy();
		});

		it('explains what happened to files that already exist', async () => {
			uploadDocument
				.mockResolvedValueOnce({ status: 'duplicate', id: invoice.id })
				.mockResolvedValueOnce({ status: 'restored', id: letter.id });
			await renderList();

			await uploadFiles('Kopie.pdf', 'Neuer Name.docx');

			expect(await screen.findByText('"Kopie.pdf" existiert bereits.')).toBeTruthy();
			// A restored document keeps its old name.
			expect(
				await screen.findByText('"Brief.docx" wurde aus dem Papierkorb wiederhergestellt.')
			).toBeTruthy();
		});

		it('continues with the next file after an error', async () => {
			uploadDocument
				.mockRejectedValueOnce(new ApiError(415, 'Nicht unterstützt'))
				.mockResolvedValueOnce({ status: 'created', id: letter.id });
			await renderList();

			await uploadFiles('Foto.png', 'Brief.docx');

			expect(await screen.findByText('Fehler 415: Nicht unterstützt')).toBeTruthy();
			expect(await screen.findByText('"Brief.docx" erfolgreich hochgeladen!')).toBeTruthy();

			await userEvent.click(screen.getAllByRole('button', { name: 'Schließen' })[0]);
			expect(screen.queryByText('Fehler 415: Nicht unterstützt')).toBeNull();
		});
	});
});
