import type { DocumentProcessing } from '@arcivo/api-contracts';
import { fireEvent, render, screen, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { tick } from 'svelte';
import { get } from 'svelte/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { goto } from '$app/navigation';
import {
	api,
	ApiError,
	type Document,
	type DocumentDetails,
	type DocumentPage,
	type Tag,
	type UploadResult
} from '$lib/api';
import { clearAccessToken, setAccessToken } from '$lib/auth';
import { events, type AppEventName } from '$lib/events';
import { documentList } from '$lib/state/document-list.svelte';
import { documentViewer } from '$lib/stores';
import { setUrl } from '$lib/testing/app-state.svelte';
import { createDeferred, createDocument } from '$lib/testing/fixtures';
import DocumentsPage from './+page.svelte';

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$app/state', () => import('$lib/testing/app-state.svelte'));

const invoice = createDocument();
const letter = createDocument({
	id: '44444444-4444-4444-8444-444444444444',
	name: 'Brief.docx',
	mimeType: 'application/msword'
});
const letterDetails: DocumentDetails = {
	...letter,
	checksum: { type: 'Buffer', data: [1, 171] },
	extension: '.docx',
	ownerId: invoice.id,
	textContent: 'Sehr geehrte Damen und Herren',
	notes: null,
	customFields: []
};

const pageOf = (documents: Document[]): DocumentPage => ({
	items: documents.map((document) => ({ ...document, matchType: null })),
	total: documents.length,
	nextCursor: null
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
	const getDocumentPage = vi.spyOn(api, 'getDocumentPage');
	const deleteDocument = vi.spyOn(api, 'deleteDocument');
	const uploadDocument = vi.spyOn(api, 'uploadDocument');
	const getThumbnail = vi.spyOn(api, 'getThumbnail');
	const handlers = new Map<
		AppEventName,
		(data: { documentId: string } & Partial<DocumentProcessing>) => void
	>();

	const names = () =>
		screen
			.queryAllByRole('row')
			.map((row) => within(row).queryAllByRole('cell')[1]?.querySelector('p')?.textContent.trim())
			.filter(Boolean);
	const row = (name: string) => screen.getByRole('row', { name: new RegExp(name) });
	const uploadFiles = (...files: string[]) =>
		userEvent.upload(
			document.querySelector<HTMLInputElement>('input[type=file]')!,
			files.map((name) => new File(['content'], name))
		);

	async function renderList(documents: Document[] = [invoice, letter]) {
		getDocumentPage.mockResolvedValue(pageOf(documents));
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
		vi.spyOn(api, 'getTags').mockResolvedValue([]);
		setUrl('/');
		documentList.reset();
		documentViewer.set(null);
	});

	afterEach(() => vi.unstubAllGlobals());

	it('asks for a login first', () => {
		clearAccessToken();

		render(DocumentsPage);

		expect(goto).toHaveBeenCalledWith('/login', { replaceState: true });
		expect(getDocumentPage).not.toHaveBeenCalled();
	});

	it('opens a document with a click', async () => {
		await renderList();

		await userEvent.click(row('Brief.docx'));

		expect(get(documentViewer)?.doc).toMatchObject(letter);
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

		expect((await screen.findByRole('alert')).textContent).toContain(
			'„Brief.docx“ konnte nicht in den Papierkorb verschoben werden.'
		);
		expect(screen.queryByRole('dialog')).toBeNull();
		expect(names()).toEqual(['Rechnung.pdf', 'Brief.docx']);
	});

	it('reports a failed download', async () => {
		vi.spyOn(api, 'downloadArchive').mockRejectedValue(new ApiError(404, 'Not found'));
		await renderList();

		await userEvent.click(within(row('Brief.docx')).getByTitle('Archivversion herunterladen'));

		expect((await screen.findByRole('alert')).textContent).toContain('Brief.docx');
	});

	it('does not claim that there are no documents when they cannot be loaded', async () => {
		getDocumentPage.mockRejectedValueOnce(new ApiError(500, 'Kaputt'));
		render(DocumentsPage);

		expect((await screen.findByRole('alert')).textContent).toBe(
			'Die Dokumente konnten nicht geladen werden.'
		);
		expect(screen.queryByText('Noch keine Dokumente vorhanden.')).toBeNull();
		expect(screen.queryByText('0 Dokumente gespeichert')).toBeNull();

		getDocumentPage.mockResolvedValue(pageOf([invoice]));
		await userEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
		await vi.waitFor(() => expect(names()).toEqual(['Rechnung.pdf']));
		expect(screen.queryByRole('alert')).toBeNull();
	});

	it('opens the menu with the button for touch screens', async () => {
		await renderList();

		await userEvent.click(screen.getByRole('button', { name: 'Aktionen für Brief.docx' }));

		expect(screen.getByRole('menu', { name: 'Aktionen für Brief.docx' })).toBeTruthy();
		expect(get(documentViewer)).toBeNull();
	});

	it('shows details from the context menu', async () => {
		vi.spyOn(api, 'getDocument').mockResolvedValue(letterDetails);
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
		await renderList();

		getDocumentPage.mockResolvedValue(pageOf([letter]));
		await userEvent.type(screen.getByRole('searchbox'), 'miete');
		await vi.waitFor(() => expect(names()).toEqual(['Brief.docx']));
		expect(getDocumentPage.mock.lastCall![0]).toEqual({ q: 'miete' });
		expect(goto).toHaveBeenLastCalledWith('/?q=miete', expect.anything());
		expect(screen.getByText('1 Ergebnis')).toBeTruthy();

		getDocumentPage.mockResolvedValue(pageOf([invoice, letter]));
		await userEvent.click(screen.getByRole('button', { name: 'Alles zurücksetzen' }));
		await vi.waitFor(() => expect(names()).toEqual(['Rechnung.pdf', 'Brief.docx']));
		expect(screen.getByText('2 Dokumente gespeichert')).toBeTruthy();
	});

	it('takes the filter from the URL and says when nothing matches', async () => {
		setUrl('/documents/?q=miete&types=pdf');
		getDocumentPage.mockResolvedValue(pageOf([]));
		render(DocumentsPage);

		expect(await screen.findByText('Kein Dokument passt zu diesem Filter.')).toBeTruthy();
		expect(getDocumentPage.mock.lastCall![0]).toEqual({ q: 'miete', types: ['pdf'] });
		expect(screen.getByRole<HTMLInputElement>('searchbox').value).toBe('miete');
	});

	it('keeps the old documents when a filter cannot be applied', async () => {
		await renderList();

		getDocumentPage.mockRejectedValueOnce(new ApiError(500, 'Kaputt'));
		setUrl('/documents/?q=miete');
		expect((await screen.findByRole('alert')).textContent).toContain(
			'Die Dokumente konnten nicht aktualisiert werden.'
		);
		expect(names()).toEqual(['Rechnung.pdf', 'Brief.docx']);

		getDocumentPage.mockResolvedValue(pageOf([letter]));
		await userEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
		await vi.waitFor(() => expect(names()).toEqual(['Brief.docx']));
		expect(screen.queryByRole('alert')).toBeNull();
	});

	it('ignores a slow answer to an older filter', async () => {
		const slow = createDeferred<DocumentPage>();
		await renderList();

		getDocumentPage.mockReturnValueOnce(slow.promise).mockResolvedValueOnce(pageOf([letter]));
		setUrl('/documents/?q=rechnung');
		await vi.waitFor(() => expect(getDocumentPage).toHaveBeenCalledTimes(2));
		setUrl('/documents/?q=miete');
		await vi.waitFor(() => expect(names()).toEqual(['Brief.docx']));
		slow.resolve(pageOf([invoice]));
		await slow.promise;
		await tick();

		expect(names()).toEqual(['Brief.docx']);
	});

	it('does not load the documents again when the access token is renewed', async () => {
		await renderList();

		setAccessToken('renewed token');
		await tick();

		expect(getDocumentPage).toHaveBeenCalledTimes(1);
	});

	it('replaces the icon as soon as the thumbnail is ready', async () => {
		await renderList();
		expect(screen.queryByRole('img', { name: 'Vorschau' })).toBeNull();

		handlers.get('document.thumbnail.generated')!({ documentId: letter.id });

		expect(await within(row('Brief.docx')).findByRole('img', { name: 'Vorschau' })).toBeTruthy();
		expect(getThumbnail.mock.calls.map(([documentId]) => documentId)).toEqual([letter.id]);
	});

	it('runs failed steps again', async () => {
		const retry = vi.spyOn(api, 'retryProcessing').mockRejectedValueOnce(new Error('offline'));
		const failed = { ...letter, processingState: 'failed', failedSteps: ['text'] } as Document;
		await renderList([invoice, failed]);
		expect(within(row('Rechnung.pdf')).queryByText('Erneut versuchen')).toBeNull();
		const button = () =>
			within(row('Brief.docx')).findByRole('button', { name: 'Brief.docx erneut verarbeiten' });

		await userEvent.click(await button());
		expect((await screen.findByRole('alert')).textContent).toContain('nicht erneut verarbeitet');

		retry.mockResolvedValueOnce();
		await userEvent.click(await button());
		expect(retry).toHaveBeenLastCalledWith(letter.id);
		await vi.waitFor(() =>
			expect(within(row('Brief.docx')).queryByText('Text für die Suche fehlt')).toBeNull()
		);
		expect(screen.queryByRole('alert')).toBeNull();
		// The click did not open the document.
		expect(get(documentViewer)).toBeNull();
	});

	describe('tags', () => {
		const tag = (id: string, name: string): Tag => ({
			id: `${id.repeat(8)}-1111-4111-8111-111111111111`,
			name,
			color: 'blue',
			description: null,
			documentCount: 2
		});
		const home = tag('a', 'Wohnung');
		const energy = tag('b', 'Strom');
		const getTagCounts = vi.spyOn(api, 'getTagCounts');

		beforeEach(() => {
			vi.spyOn(api, 'getTags').mockResolvedValue([home, energy]);
			getTagCounts.mockResolvedValue({
				tags: [
					{ id: home.id, count: 2 },
					{ id: energy.id, count: 1 }
				],
				untagged: 1
			});
		});

		it('leads from a tag to the tags that its documents have as well', async () => {
			await renderList();
			await userEvent.click(await screen.findByRole('button', { name: 'Wohnung 2' }));

			const narrow = within(await screen.findByRole('region', { name: 'Weiter eingrenzen' }));
			expect(getTagCounts).toHaveBeenLastCalledWith({ tags: [home.id] });
			expect(narrow.getAllByRole('button').map(({ textContent }) => textContent!.trim())).toEqual([
				'Strom 1'
			]);
		});

		it('gives a document its first tag', async () => {
			vi.spyOn(api, 'getDocument').mockResolvedValue(letterDetails);
			const update = vi
				.spyOn(api, 'updateDocument')
				.mockResolvedValue({ ...letterDetails, tags: [home] });
			await renderList();

			await userEvent.click(screen.getByRole('button', { name: 'Tag für „Brief.docx“ wählen' }));
			await userEvent.click(screen.getByRole('combobox', { name: /Tags für/ }));
			await userEvent.click(await screen.findByRole('option', { name: /Wohnung/ }));
			await userEvent.click(screen.getByRole('button', { name: 'Speichern' }));

			await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
			expect(update).toHaveBeenCalledWith(letter.id, { tagIds: [home.id] });
			expect(within(row('Brief.docx')).getByText('Wohnung')).toBeTruthy();
		});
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

			getDocumentPage.mockResolvedValue(
				pageOf([{ ...letter, processingState: 'processing' }, invoice])
			);
			upload.resolve({ status: 'created', id: letter.id });
			expect(await screen.findByText('"Brief.docx" erfolgreich hochgeladen!')).toBeTruthy();
			await vi.waitFor(() => expect(names()).toEqual(['Brief.docx', 'Rechnung.pdf']));
			expect(within(row('Brief.docx')).getByTitle('Vorschau wird erstellt')).toBeTruthy();

			handlers.get('document.processing.finished')!({
				documentId: letter.id,
				processingState: 'failed',
				failedSteps: ['conversion']
			});
			expect(
				await within(row('Brief.docx')).findByTitle('Vorschau konnte nicht erstellt werden')
			).toBeTruthy();
		});

		it('explains what happened to files that already exist', async () => {
			uploadDocument
				.mockResolvedValueOnce({ status: 'duplicate', id: invoice.id })
				.mockResolvedValueOnce({ status: 'restored', id: letter.id });
			vi.spyOn(api, 'getDocument').mockResolvedValue(letterDetails);
			await renderList();

			await uploadFiles('Kopie.pdf', 'Neuer Name.docx');

			expect(await screen.findByText('"Kopie.pdf" existiert bereits.')).toBeTruthy();
			// A restored document keeps its old name.
			expect(
				await screen.findByText('"Brief.docx" wurde aus dem Papierkorb wiederhergestellt.')
			).toBeTruthy();
		});

		it('closes messages by itself, except for errors', async () => {
			uploadDocument
				.mockRejectedValueOnce(new ApiError(415, 'Nicht unterstützt'))
				.mockResolvedValueOnce({ status: 'created', id: letter.id });
			await renderList();
			vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
			try {
				const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
				const files = ['Foto.png', 'Brief.docx'].map((name) => new File(['content'], name));
				Object.defineProperty(input, 'files', { value: files, configurable: true });
				await fireEvent.change(input);
				const success = '"Brief.docx" erfolgreich hochgeladen!';
				await vi.waitFor(() => expect(screen.getByText(success)).toBeTruthy());

				await vi.advanceTimersByTimeAsync(6000);

				expect(screen.queryByText(success)).toBeNull();
				expect(screen.getByText('Fehler 415: Nicht unterstützt')).toBeTruthy();
			} finally {
				vi.useRealTimers();
			}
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
