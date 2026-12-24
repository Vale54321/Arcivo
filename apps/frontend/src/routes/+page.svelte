<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount, untrack } from 'svelte';
	import { page } from '$app/state';
	import {
		acceptsDocuments,
		DEFAULT_DOCUMENT_SORT,
		documentFilterToParams
	} from '@arcivo/api-contracts';
	import {
		api,
		ApiError,
		type Document,
		type DocumentDetails,
		type DocumentFilter,
		type DocumentTag
	} from '$lib/api';
	import { documentViewer, uploadOpen } from '$lib/stores';
	import { events } from '$lib/events';
	import { accessToken, getAccessToken } from '$lib/auth';
	import { Button } from '@arcivo/ui-components';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import DocumentContextMenu from '$lib/components/documents/DocumentContextMenu.svelte';
	import DocumentInfoModal from '$lib/components/documents/DocumentInfoModal.svelte';
	import DocumentsGrid from '$lib/components/documents/DocumentsGrid.svelte';
	import DocumentsList from '$lib/components/documents/DocumentsList.svelte';
	import DocumentsPageHeader from '$lib/components/documents/DocumentsPageHeader.svelte';
	import DragDropOverlay from '$lib/components/documents/DragDropOverlay.svelte';
	import UploadToastPanel from '$lib/components/documents/UploadToastPanel.svelte';
	import { loadSavedDocument } from '$lib/components/documents/metadata-autosave.svelte';
	import FilterBar from '$lib/components/filters/FilterBar.svelte';
	import {
		describeFilter,
		filterFromUrl,
		isSameFilter
	} from '$lib/components/filters/document-filter';
	import { findOpenFolder, type Folder } from '$lib/components/folders/folder';
	import FolderPickerModal from '$lib/components/folders/FolderPickerModal.svelte';
	import YearTabs from '$lib/components/folders/YearTabs.svelte';
	import { documentList } from '$lib/state/document-list.svelte';
	import { addFailure, folders } from '$lib/state/folders.svelte';
	import { savedSearches } from '$lib/state/saved-searches.svelte';
	import { tagsState } from '$lib/state/tags.svelte';
	import { updateRecentDocument } from '$lib/state/recent-documents';
	import {
		archiveFilename,
		displayTitle,
		formatSize,
		mimeIcon,
		mimeLabel,
		truncateFilename
	} from '$lib/components/documents/document-formatters';

	const UPLOAD_MESSAGE_MS = 6000;

	type UploadMessage = { id: number; msg: string; type: 'success' | 'error' | 'info' };

	let fileInput = $state<HTMLInputElement | null>(null);
	let pendingFile = $state<string | null>(null);
	let checksumming = $state(false);
	let uploadProgress = $state(0);
	let uploadResults = $state<UploadMessage[]>([]);
	let lastUploadMessageId = 0;
	let actionError = $state('');
	let dragOver = $state(false);
	let viewMode = $state<'list' | 'grid'>(
		(typeof localStorage !== 'undefined'
			? (localStorage.getItem('arcivo:viewMode') as 'list' | 'grid')
			: null) ?? 'grid'
	);
	let confirmOpen = $state(false);
	let confirmDoc = $state<Document | null>(null);
	let deleteLoading = $state(false);
	let ctxMenu = $state<{ x: number; y: number; doc: Document } | null>(null);
	let infoDoc = $state<Document | DocumentDetails | null>(null);
	let infoLoading = $state(false);
	let folderDoc = $state.raw<Document | null>(null);

	// The URL holds the filter, so that reloading, going back and sharing a link work.
	// A new filter is assigned at once, because the URL follows a moment later.
	let filter = $derived(filterFromUrl(page.url));
	let filterKey = $derived(documentFilterToParams(filter).toString());
	let filtered = $derived(describeFilter(filter, []).length > 0);
	let openFolder = $derived(findOpenFolder(filter, savedSearches.all));
	let resultLabel = $derived(
		filtered
			? `${documentList.total} Ergebnis${documentList.total === 1 ? '' : 'se'}`
			: `${documentList.total} Dokument${documentList.total === 1 ? '' : 'e'}`
	);
	let emptyHint = $derived(
		openFolder && acceptsDocuments(openFolder.filter)
			? 'Hier ist noch nichts. Lade Dokumente hoch, oder lege vorhandene über ihr Menü in diesen Ordner.'
			: undefined
	);
	let showSkeleton = $derived(documentList.loading && documentList.docs.length === 0);

	// Stays the same when the access token is renewed.
	let isLoggedIn = $derived(Boolean($accessToken));

	$effect(() => {
		void filterKey;
		// A document that opens keeps the filter in its URL, but the list goes away.
		if (isLoggedIn && isListRoute()) untrack(() => void documentList.show(filter));
	});

	$effect(() => {
		if ($uploadOpen) {
			fileInput?.click();
			uploadOpen.set(false);
		}
	});

	onMount(() => {
		if (!getAccessToken()) {
			void goto(resolve('/login'), { replaceState: true });
			return;
		}
		// The filter shows the names of the tags.
		void tagsState.load().catch((error) => console.error('Tags nicht geladen:', error));

		const unsubscribeGenerated = events.on('document.thumbnail.generated', ({ documentId }) => {
			documentList.markThumbnailReady(documentId);
			if (infoDoc?.id === documentId) {
				infoDoc = { ...infoDoc, hasThumbnail: true };
			}
		});
		const unsubscribeFinished = events.on(
			'document.processing.finished',
			({ documentId, ...result }) => documentList.markProcessed(documentId, result)
		);

		return () => {
			unsubscribeGenerated();
			unsubscribeFinished();
		};
	});

	function isListRoute(): boolean {
		return ['/', '/documents/'].includes(page.url.pathname);
	}

	function setFilter(next: DocumentFilter, { replace = false } = {}) {
		// With a single tag there is nothing to choose between.
		if (!next.tags || next.tags.length < 2) next = { ...next, tagMode: undefined };
		if (isSameFilter(next, filter)) return;
		filter = next;
		const params = documentFilterToParams(next).toString();
		void goto(resolve(page.url.pathname as '/') + (params ? `?${params}` : ''), {
			replaceState: replace,
			keepFocus: true,
			noScroll: true
		});
	}

	function addTag({ id }: DocumentTag) {
		if (filter.tags?.includes(id)) return;
		setFilter({ ...filter, tags: [...(filter.tags ?? []), id], untagged: undefined });
	}

	function setViewMode(mode: 'list' | 'grid') {
		viewMode = mode;
		localStorage.setItem('arcivo:viewMode', mode);
	}

	function onPageDragEnter(e: DragEvent) {
		if (e.dataTransfer?.types.includes('Files')) dragOver = true;
	}

	function onPageDragLeave(e: DragEvent) {
		if ((e.target as HTMLElement)?.nodeName === 'HTML' || (e.clientX === 0 && e.clientY === 0)) {
			dragOver = false;
		}
	}

	function onPageDragOver(e: DragEvent) {
		e.preventDefault();
	}

	function onPageDrop(e: DragEvent) {
		e.preventDefault();
		dragOver = false;
		const files = e.dataTransfer?.files;
		if (files?.length) uploadFiles(files);
	}

	function saveBlob(blob: Blob, filename: string) {
		const anchor = document.createElement('a');
		anchor.href = URL.createObjectURL(blob);
		anchor.download = filename;
		anchor.click();
		URL.revokeObjectURL(anchor.href);
	}

	function openArchive(doc: Document) {
		const match = documentList.docs.find(({ id }) => id === doc.id)?.matchType;
		// Shows where the text is in the document.
		const inContent = match === 'content' || match === 'both';
		documentViewer.set({ doc, searchQuery: inContent ? filter.q : undefined });
		if (window.location.pathname !== `/documents/${encodeURIComponent(doc.id)}/`) {
			void goto(resolve(`/documents/${encodeURIComponent(doc.id)}/`) + page.url.search);
		}
	}

	async function downloadArchive(doc: Document) {
		actionError = '';
		try {
			saveBlob(await api.downloadArchive(doc.id), archiveFilename(doc.name));
		} catch (error) {
			actionError = `Die Archivversion von „${displayTitle(doc)}“ konnte nicht heruntergeladen werden.`;
			console.error('Archiv konnte nicht heruntergeladen werden:', error);
		}
	}

	async function downloadOriginal(doc: Document) {
		actionError = '';
		try {
			saveBlob(await api.downloadOriginal(doc.id), doc.name);
		} catch (error) {
			actionError = `„${displayTitle(doc)}“ konnte nicht heruntergeladen werden.`;
			console.error('Original konnte nicht heruntergeladen werden:', error);
		}
	}

	async function retryProcessing(doc: Document) {
		actionError = '';
		// Before the request, because the result may arrive before its answer.
		documentList.markProcessing(doc.id);
		try {
			await api.retryProcessing(doc.id);
		} catch (error) {
			const { processingState, failedSteps } = doc;
			documentList.markProcessed(doc.id, { processingState, failedSteps });
			actionError = `„${displayTitle(doc)}“ konnte nicht erneut verarbeitet werden.`;
			console.error('Erneute Verarbeitung fehlgeschlagen:', error);
		}
	}

	function promptDelete(doc: Document, e: MouseEvent) {
		e.stopPropagation();
		confirmDoc = doc;
		confirmOpen = true;
	}

	function promptDeleteFromContext(doc: Document) {
		confirmDoc = doc;
		confirmOpen = true;
	}

	async function confirmDelete() {
		const doc = confirmDoc;
		if (!doc) return;
		actionError = '';
		deleteLoading = true;
		try {
			await api.deleteDocument(doc.id);
			documentList.remove(doc.id);
		} catch (error) {
			actionError = `„${displayTitle(doc)}“ konnte nicht in den Papierkorb verschoben werden.`;
			console.error('Löschen fehlgeschlagen:', error);
		} finally {
			deleteLoading = false;
			confirmOpen = false;
			confirmDoc = null;
		}
	}

	async function uploadFiles(files: FileList) {
		uploadResults = [];
		// Copied before the first `await`, because the list can be emptied.
		const queue = Array.from(files);
		const folder = await findUploadFolder();
		for (const file of queue) {
			await uploadFile(file, folder);
		}
	}

	/** The open folder, if it can give its tags to the uploaded documents. */
	async function findUploadFolder(): Promise<Folder | undefined> {
		const target = filter;
		if (target.tags && !savedSearches.loaded) {
			try {
				await savedSearches.load();
			} catch {
				addUploadMessage(
					'Die Ordner konnten nicht geladen werden. Die Dokumente liegen nur unter „Dokumente“.',
					'error'
				);
			}
		}
		const folder = findOpenFolder(target, savedSearches.all);
		return folder && acceptsDocuments(folder.filter) ? folder : undefined;
	}

	async function computeChecksum(file: File): Promise<string> {
		const buffer = await file.arrayBuffer();
		return new Promise<string>((resolve, reject) => {
			const worker = new Worker(new URL('$lib/checksum.worker.ts', import.meta.url), {
				type: 'module'
			});
			worker.onmessage = (e: MessageEvent<string>) => {
				worker.terminate();
				resolve(e.data);
			};
			worker.onerror = (e) => {
				worker.terminate();
				reject(e);
			};
			worker.postMessage(buffer, [buffer]);
		});
	}

	async function uploadFile(file: File, folder?: Folder) {
		pendingFile = file.name;
		uploadProgress = 0;
		checksumming = true;
		const checksum = await computeChecksum(file);
		checksumming = false;

		try {
			const result = await api.uploadDocument(file, {
				checksum,
				onProgress: (percent) => {
					uploadProgress = percent;
				}
			});
			if (folder) await addUploadToFolder(folder, result.id, file.name);
			void documentList.reload();
			if (result.status === 'duplicate') {
				addUploadMessage(`"${file.name}" existiert bereits.`, 'info');
			} else if (result.status === 'restored') {
				// The document keeps its old name, which can differ from the uploaded file.
				const name = await api.getDocument(result.id).then(displayTitle, () => file.name);
				addUploadMessage(`"${name}" wurde aus dem Papierkorb wiederhergestellt.`, 'success');
			} else {
				addUploadMessage(`"${file.name}" erfolgreich hochgeladen!`, 'success');
			}
		} catch (error) {
			const msg =
				error instanceof ApiError
					? `Fehler ${error.status}: ${error.message}`
					: (error as Error).message;
			addUploadMessage(msg, 'error');
		} finally {
			checksumming = false;
			pendingFile = null;
			uploadProgress = 0;
		}
	}

	/** The upload itself has worked, so an error here must not look like a failed upload. */
	async function addUploadToFolder(folder: Folder, documentId: string, name: string) {
		try {
			await folders.add(folder, documentId);
		} catch (error) {
			addUploadMessage(addFailure(error, name, folder), 'error');
		}
	}

	function onFileChange() {
		if (!fileInput?.files?.length) return;
		void uploadFiles(fileInput.files);
		// Otherwise choosing the same file again, for example after an error, does
		// nothing. The files are already copied at this point.
		fileInput.value = '';
	}

	function openContextMenu(e: MouseEvent, doc: Document) {
		e.preventDefault();
		e.stopPropagation();
		if (e.type === 'click') {
			// The menu button, which can also be used with the keyboard.
			const button = (e.currentTarget as HTMLElement).getBoundingClientRect();
			ctxMenu = { x: button.left, y: button.bottom, doc };
		} else {
			ctxMenu = { x: e.clientX, y: e.clientY, doc };
		}
	}

	function closeContextMenu() {
		ctxMenu = null;
	}

	async function openInfo(doc: Document) {
		infoDoc = doc;
		infoLoading = true;
		try {
			const full = await loadSavedDocument(doc.id);
			// The dialog may have been closed or show another document by now.
			if (infoDoc?.id === doc.id) infoDoc = full;
		} catch (error) {
			console.error('Details konnten nicht geladen werden:', error);
		} finally {
			if (infoDoc?.id === doc.id) infoLoading = false;
		}
	}

	function onDocumentSaved(saved: DocumentDetails) {
		// The last change is saved when the dialog closes, so it may be gone already.
		if (infoDoc?.id === saved.id) infoDoc = saved;
		documentList.update(saved);
		updateRecentDocument(saved);
	}

	/** Errors stay until they are closed, everything else disappears by itself. */
	function addUploadMessage(msg: string, type: UploadMessage['type']) {
		const id = ++lastUploadMessageId;
		uploadResults = [...uploadResults, { id, msg, type }];
		if (type !== 'error') setTimeout(() => removeUploadResult(id), UPLOAD_MESSAGE_MS);
	}

	function removeUploadResult(id: number) {
		uploadResults = uploadResults.filter((result) => result.id !== id);
	}
</script>

<ConfirmDialog
	bind:open={confirmOpen}
	title="In den Papierkorb verschieben"
	message={confirmDoc ? `„${displayTitle(confirmDoc)}" wird in den Papierkorb verschoben.` : ''}
	confirmLabel="Verschieben"
	loading={deleteLoading}
	onConfirm={confirmDelete}
	onCancel={() => {
		confirmOpen = false;
		confirmDoc = null;
	}}
/>

<DocumentsPageHeader
	folderName={openFolder?.name}
	description={documentList.failed && documentList.docs.length === 0
		? undefined
		: filtered
			? resultLabel
			: `${resultLabel} gespeichert`}
	{viewMode}
	onSetViewMode={setViewMode}
/>

<input type="file" multiple bind:this={fileInput} onchange={onFileChange} class="sr-only" />

<FilterBar {filter} {resultLabel} loading={documentList.loading} onChange={setFilter} />

{#if openFolder && isListRoute()}
	<YearTabs {filter} onChange={setFilter} />
{/if}

{#if documentList.failed}
	<div
		class="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
	>
		<p role="alert">
			{documentList.docs.length > 0
				? 'Die Dokumente konnten nicht aktualisiert werden.'
				: 'Die Dokumente konnten nicht geladen werden.'}
		</p>
		<Button size="sm" onclick={() => void documentList.show(filter)}>Erneut versuchen</Button>
	</div>
{/if}

{#if actionError}
	<p
		role="alert"
		class="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
	>
		{actionError}
	</p>
{/if}

<svelte:window
	ondragenter={onPageDragEnter}
	ondragleave={onPageDragLeave}
	ondragover={onPageDragOver}
	ondrop={onPageDrop}
/>

<!-- The old documents stay until the new ones are here, so that nothing flickers. -->
<div
	class="flex min-h-0 flex-col transition-opacity delay-150 {viewMode === 'list'
		? 'flex-1'
		: ''} {documentList.loading && !showSkeleton ? 'opacity-50' : ''}"
	aria-busy={documentList.loading}
>
	<DragDropOverlay
		visible={dragOver}
		onFilesDropped={uploadFiles}
		onClose={() => (dragOver = false)}
	/>

	{#if documentList.failed && documentList.docs.length === 0}
		<!-- The message above takes the place of the empty list. -->
	{:else if viewMode === 'list'}
		<DocumentsList
			docs={documentList.docs}
			loading={showSkeleton}
			{filtered}
			{emptyHint}
			{mimeIcon}
			sort={filter.sort ?? DEFAULT_DOCUMENT_SORT}
			onSort={(sort) =>
				setFilter({ ...filter, sort: sort === DEFAULT_DOCUMENT_SORT ? undefined : sort })}
			{mimeLabel}
			{formatSize}
			onRetry={retryProcessing}
			onOpenArchive={openArchive}
			onOpenContextMenu={openContextMenu}
			onDownloadArchive={downloadArchive}
			onDownloadOriginal={downloadOriginal}
			onDelete={promptDelete}
			onSelectTag={addTag}
			onClearFilter={() => setFilter({ sort: filter.sort })}
		/>
	{:else}
		<DocumentsGrid
			docs={documentList.docs}
			loading={showSkeleton}
			{filtered}
			{emptyHint}
			{mimeIcon}
			{formatSize}
			{truncateFilename}
			onRetry={retryProcessing}
			onOpenArchive={openArchive}
			onOpenContextMenu={openContextMenu}
			onDownloadArchive={downloadArchive}
			onDownloadOriginal={downloadOriginal}
			onDelete={promptDelete}
			onSelectTag={addTag}
			onClearFilter={() => setFilter({ sort: filter.sort })}
		/>
	{/if}
</div>

<DocumentContextMenu
	state={ctxMenu}
	onClose={closeContextMenu}
	onOpenArchive={openArchive}
	onDownloadArchive={downloadArchive}
	onDownloadOriginal={downloadOriginal}
	onOpenInfo={openInfo}
	onChooseFolder={(doc) => (folderDoc = doc)}
	onDelete={promptDeleteFromContext}
/>

{#if folderDoc}
	<FolderPickerModal doc={folderDoc} onClose={() => (folderDoc = null)} />
{/if}

<UploadToastPanel
	{pendingFile}
	{checksumming}
	{uploadProgress}
	{uploadResults}
	onDismiss={removeUploadResult}
/>

<DocumentInfoModal
	{infoDoc}
	loading={infoLoading}
	{mimeIcon}
	{mimeLabel}
	{formatSize}
	onSaved={onDocumentSaved}
	onClose={() => (infoDoc = null)}
/>
