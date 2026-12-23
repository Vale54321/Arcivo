<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { api, ApiError, type Document, type DocumentDetails, type SearchResult } from '$lib/api';
	import { documentViewer, savedDocument, uploadOpen, searchQuery } from '$lib/stores';
	import { events } from '$lib/events';
	import { getAccessToken } from '$lib/auth';
	import { Button } from '@arcivo/ui-components';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import ActiveSearchBanner from '$lib/components/documents/ActiveSearchBanner.svelte';
	import DocumentContextMenu from '$lib/components/documents/DocumentContextMenu.svelte';
	import DocumentInfoModal from '$lib/components/documents/DocumentInfoModal.svelte';
	import DocumentsGrid from '$lib/components/documents/DocumentsGrid.svelte';
	import DocumentsList from '$lib/components/documents/DocumentsList.svelte';
	import DocumentsPageHeader from '$lib/components/documents/DocumentsPageHeader.svelte';
	import DragDropOverlay from '$lib/components/documents/DragDropOverlay.svelte';
	import UploadToastPanel from '$lib/components/documents/UploadToastPanel.svelte';
	import { loadSavedDocument } from '$lib/components/documents/metadata-autosave.svelte';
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
	let docs = $state<Document[]>([]);
	let loading = $state(true);
	let pendingFile = $state<string | null>(null);
	let checksumming = $state(false);
	let uploadProgress = $state(0);
	let uploadResults = $state<UploadMessage[]>([]);
	let lastUploadMessageId = 0;
	let loadFailed = $state(false);
	let searchError = $state('');
	let actionError = $state('');
	// Answers can arrive in a different order. Only the latest search counts.
	let latestSearch = 0;
	let dragOver = $state(false);
	let activeSearch = $state('');
	let searchResults = $state<SearchResult[]>([]);
	let searchLoading = $state(false);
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
	let thumbnailStates = $state<Record<string, 'pending' | 'failed'>>({});

	let displayDocs = $derived(activeSearch ? searchResults : docs);
	let listError = $derived.by(() => {
		if (activeSearch) return searchError;
		if (!loadFailed) return '';
		return docs.length > 0
			? 'Die Dokumente konnten nicht aktualisiert werden.'
			: 'Die Dokumente konnten nicht geladen werden.';
	});

	$effect(() => {
		if ($searchQuery) runSearch($searchQuery);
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
		void loadDocuments();

		const unsubscribeGenerated = events.on('document.thumbnail.generated', ({ documentId }) => {
			clearThumbnailState(documentId);
			docs = markThumbnailReady(docs, documentId);
			searchResults = markThumbnailReady(searchResults, documentId);
			if (infoDoc?.id === documentId) {
				infoDoc = { ...infoDoc, hasThumbnail: true };
			}
		});
		const unsubscribeFailed = events.on('document.thumbnail.failed', ({ documentId }) => {
			thumbnailStates = { ...thumbnailStates, [documentId]: 'failed' };
		});

		// When the viewer closes, its last change may still be on the way.
		const unsubscribeSaved = savedDocument.subscribe((saved) => {
			if (saved) showSavedDocument(saved);
		});

		return () => {
			unsubscribeSaved();
			unsubscribeGenerated();
			unsubscribeFailed();
		};
	});

	function clearThumbnailState(documentId: string) {
		const nextStates = { ...thumbnailStates };
		delete nextStates[documentId];
		thumbnailStates = nextStates;
	}

	function markThumbnailReady<T extends Document>(documents: T[], documentId: string): T[] {
		return documents.map((document) =>
			document.id === documentId ? { ...document, hasThumbnail: true } : document
		);
	}

	async function runSearch(query: string) {
		const search = ++latestSearch;
		activeSearch = query;
		searchLoading = true;
		searchError = '';
		try {
			const found = await api.searchDocuments(query);
			if (search === latestSearch) searchResults = found;
		} catch (error) {
			if (search !== latestSearch) return;
			searchResults = [];
			// The server answers a search without results with 404.
			if (!(error instanceof ApiError && error.status === 404)) {
				searchError = 'Die Suche ist derzeit nicht verfügbar.';
			}
		} finally {
			if (search === latestSearch) searchLoading = false;
		}
	}

	function retry() {
		if (activeSearch) void runSearch(activeSearch);
		else void loadDocuments(docs.length === 0);
	}

	function clearSearch() {
		latestSearch += 1;
		searchLoading = false;
		searchError = '';
		activeSearch = '';
		searchResults = [];
		searchQuery.set('');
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

	async function loadDocuments(showSkeleton = true) {
		if (showSkeleton) {
			loading = true;
			loadFailed = false;
		}
		try {
			docs = await api.getDocuments();
			loadFailed = false;
		} catch (error) {
			loadFailed = true;
			console.error('Fehler beim Laden:', error);
		} finally {
			if (showSkeleton) loading = false;
		}
	}

	function saveBlob(blob: Blob, filename: string) {
		const anchor = document.createElement('a');
		anchor.href = URL.createObjectURL(blob);
		anchor.download = filename;
		anchor.click();
		URL.revokeObjectURL(anchor.href);
	}

	function openArchive(doc: Document) {
		documentViewer.set({ doc });
		if (window.location.pathname !== `/documents/${encodeURIComponent(doc.id)}/`) {
			void goto(resolve(`/documents/${encodeURIComponent(doc.id)}/`));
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
			docs = docs.filter(({ id }) => id !== doc.id);
			if (activeSearch) searchResults = searchResults.filter(({ id }) => id !== doc.id);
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
		for (const file of Array.from(files)) {
			await uploadFile(file);
		}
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

	async function uploadFile(file: File) {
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
			const reload = loadDocuments(false);
			if (result.status === 'duplicate') {
				addUploadMessage(`"${file.name}" existiert bereits.`, 'info');
			} else if (result.status === 'restored') {
				// The document keeps its old name, which can differ from the uploaded file.
				await reload;
				const restored = docs.find((doc) => doc.id === result.id);
				const name = restored ? displayTitle(restored) : file.name;
				addUploadMessage(`"${name}" wurde aus dem Papierkorb wiederhergestellt.`, 'success');
			} else {
				thumbnailStates = { ...thumbnailStates, [result.id]: 'pending' };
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
		showSavedDocument(saved);
		updateRecentDocument(saved);
	}

	function showSavedDocument(saved: DocumentDetails) {
		docs = docs.map((doc) => (doc.id === saved.id ? saved : doc));
		searchResults = searchResults.map((doc) =>
			doc.id === saved.id ? { ...saved, matchType: doc.matchType } : doc
		);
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
	{activeSearch}
	documentCount={loadFailed && docs.length === 0 ? undefined : docs.length}
	resultCount={searchError ? undefined : searchResults.length}
	{viewMode}
	onSetViewMode={setViewMode}
/>

<input type="file" multiple bind:this={fileInput} onchange={onFileChange} class="sr-only" />

<ActiveSearchBanner {activeSearch} {searchLoading} onClear={clearSearch} />

{#if actionError}
	<p
		role="alert"
		class="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
	>
		{actionError}
	</p>
{/if}

{#if listError}
	<div class="mb-4 flex flex-col items-center gap-4 py-8 text-sm text-neutral-500">
		<p role="alert">{listError}</p>
		<Button onclick={retry}>Erneut versuchen</Button>
	</div>
{/if}

<svelte:window
	ondragenter={onPageDragEnter}
	ondragleave={onPageDragLeave}
	ondragover={onPageDragOver}
	ondrop={onPageDrop}
/>

<div class="flex min-h-0 flex-col {viewMode === 'list' ? 'flex-1' : ''}">
	<DragDropOverlay
		visible={dragOver}
		onFilesDropped={uploadFiles}
		onClose={() => (dragOver = false)}
	/>

	{#if listError && displayDocs.length === 0 && !loading}
		<!-- The message above takes the place of the empty list. -->
	{:else if viewMode === 'list'}
		<DocumentsList
			docs={displayDocs}
			{loading}
			{activeSearch}
			{mimeIcon}
			{mimeLabel}
			{formatSize}
			thumbnailStatus={(id) => thumbnailStates[id] ?? null}
			onOpenArchive={openArchive}
			onOpenContextMenu={openContextMenu}
			onDownloadArchive={downloadArchive}
			onDownloadOriginal={downloadOriginal}
			onDelete={promptDelete}
		/>
	{:else}
		<DocumentsGrid
			docs={displayDocs}
			{loading}
			{activeSearch}
			{mimeIcon}
			{formatSize}
			{truncateFilename}
			thumbnailStatus={(id) => thumbnailStates[id] ?? null}
			onOpenArchive={openArchive}
			onOpenContextMenu={openContextMenu}
			onDownloadArchive={downloadArchive}
			onDownloadOriginal={downloadOriginal}
			onDelete={promptDelete}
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
	onDelete={promptDeleteFromContext}
/>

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
