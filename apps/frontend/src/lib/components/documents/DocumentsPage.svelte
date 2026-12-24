<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount, untrack } from 'svelte';
	import { page } from '$app/state';
	import {
		DEFAULT_DOCUMENT_SORT,
		documentFilterFromParams,
		documentFilterToParams
	} from '@arcivo/api-contracts';
	import {
		api,
		type Document,
		type DocumentDetails,
		type DocumentFilter,
		type DocumentTag
	} from '$lib/api';
	import { documentViewer } from '$lib/stores';
	import { events } from '$lib/events';
	import { accessToken, getAccessToken } from '$lib/auth';
	import { Button } from '@arcivo/ui-components';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import DocumentContextMenu from '$lib/components/documents/DocumentContextMenu.svelte';
	import DocumentInfoModal from '$lib/components/documents/DocumentInfoModal.svelte';
	import DocumentsGrid from '$lib/components/documents/DocumentsGrid.svelte';
	import DocumentsList from '$lib/components/documents/DocumentsList.svelte';
	import DocumentsPageHeader from '$lib/components/documents/DocumentsPageHeader.svelte';
	import DocumentUploader from '$lib/components/documents/DocumentUploader.svelte';
	import { loadSavedDocument } from '$lib/components/documents/metadata-autosave.svelte';
	import FilterBar from '$lib/components/filters/FilterBar.svelte';
	import {
		describeFilter,
		filterFromUrl,
		isSameFilter,
		placeOf,
		searchedInSubfolders,
		withoutPlace
	} from '$lib/components/filters/document-filter';
	import DocumentMover from '$lib/components/folders/DocumentMover.svelte';
	import FolderBar from '$lib/components/folders/FolderBar.svelte';
	import FolderTile from '$lib/components/folders/FolderTile.svelte';
	import { documentList } from '$lib/state/document-list.svelte';
	import { foldersState } from '$lib/state/folders.svelte';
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

	let actionError = $state('');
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

	// The URL holds the filter, so that reloading, going back and sharing a link work.
	// A new filter is assigned at once, because the URL follows a moment later.
	let filter = $derived(filterFromUrl(page.url));
	let filterKey = $derived(documentFilterToParams(filter).toString());
	let filtered = $derived(describeFilter(withoutPlace(filter), []).length > 0);
	let folder = $derived(foldersState.find(filter.folder));
	let folderMissing = $derived(Boolean(filter.folder) && foldersState.loaded && !folder);
	let subfolders = $derived(filter.folder && !filtered ? foldersState.children(filter.folder) : []);
	let inPlace = $derived(Boolean(filter.folder || filter.unfiled));
	let emptyText = $derived(
		filter.unfiled
			? 'Alles einsortiert. Hier liegt nichts mehr.'
			: filter.folder
				? 'In diesem Ordner liegt noch kein Dokument. Lade hier etwas hoch oder lege ein vorhandenes Dokument hinein.'
				: undefined
	);
	let mover = $state<DocumentMover | null>(null);
	let resultLabel = $derived(
		filtered
			? `${documentList.total} Ergebnis${documentList.total === 1 ? '' : 'se'}`
			: `${documentList.total} Dokument${documentList.total === 1 ? '' : 'e'}`
	);
	/** The list still has the documents of the folder that was open before. */
	let otherPlaceShown = $derived.by(() => {
		if (!documentList.loading || documentList.shownKey === null) return false;
		const shown = placeOf(documentFilterFromParams(new URLSearchParams(documentList.shownKey)));
		return !isSameFilter(shown, placeOf(filter));
	});
	let showSkeleton = $derived(
		documentList.loading && (documentList.docs.length === 0 || otherPlaceShown)
	);

	// Stays the same when the access token is renewed.
	let isLoggedIn = $derived(Boolean($accessToken));

	$effect(() => {
		void filterKey;
		// A document that opens keeps the filter in its URL, but the list goes away.
		if (isLoggedIn && isListRoute()) untrack(() => void documentList.show(filter));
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
		return page.url.pathname === '/documents/';
	}

	function setFilter(next: DocumentFilter, { replace = false } = {}) {
		// With a single tag there is nothing to choose between.
		if (!next.tags || next.tags.length < 2) next = { ...next, tagMode: undefined };
		next = searchedInSubfolders(next);
		if (isSameFilter(next, filter)) return;
		filter = next;
		const params = documentFilterToParams(next).toString();
		void goto(resolve('/documents/') + (params ? `?${params}` : ''), {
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
			void foldersState.load();
		} catch (error) {
			actionError = `„${displayTitle(doc)}“ konnte nicht in den Papierkorb verschoben werden.`;
			console.error('Löschen fehlgeschlagen:', error);
		} finally {
			deleteLoading = false;
			confirmOpen = false;
			confirmDoc = null;
		}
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

<DocumentMover bind:this={mover} {filter} />

<DocumentUploader folderId={folder?.id} />

{#snippet subfolderTiles()}
	<ul class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-label="Unterordner">
		{#each subfolders as subfolder (subfolder.id)}
			<li class="grid min-w-0 grid-cols-1"><FolderTile folder={subfolder} compact /></li>
		{/each}
	</ul>
{/snippet}

{#if inPlace}
	<FolderBar {folder} />
{/if}

{#if folderMissing}
	<div class="flex flex-col items-center gap-4 py-16 text-center text-sm text-neutral-500">
		<p>Diesen Ordner gibt es nicht mehr. Seine Dokumente sind noch da.</p>
		<Button onclick={() => void goto(resolve('/'))}>Zu den Ordnern</Button>
	</div>
{:else}
	<DocumentsPageHeader
		title={filter.unfiled
			? 'Nicht einsortiert'
			: filter.folder
				? (folder?.name ?? 'Ordner')
				: undefined}
		description={documentList.failed && documentList.docs.length === 0
			? undefined
			: otherPlaceShown
				? 'Wird geladen …'
				: filtered || inPlace
					? resultLabel
					: `${resultLabel} gespeichert`}
		{viewMode}
		onSetViewMode={setViewMode}
	/>

	<FilterBar {filter} {resultLabel} loading={documentList.loading} onChange={setFilter} />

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

	<!-- The old documents stay until the new ones are here, so that nothing flickers. -->
	<div
		class="flex min-h-0 flex-col transition-opacity delay-150 {viewMode === 'list'
			? 'flex-1'
			: ''} {documentList.loading && !showSkeleton ? 'opacity-50' : ''}"
		aria-busy={documentList.loading}
	>
		{#if documentList.failed && documentList.docs.length === 0}
			<!-- The message above takes the place of the empty list. -->
		{:else if viewMode === 'list'}
			<DocumentsList
				docs={documentList.docs}
				loading={showSkeleton}
				{filtered}
				folderId={filter.folder}
				{emptyText}
				before={subfolders.length > 0 ? subfolderTiles : undefined}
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
				onMove={(doc) => mover?.open(doc)}
				onSelectTag={addTag}
				onClearFilter={() => setFilter({ ...placeOf(filter), sort: filter.sort })}
			/>
		{:else}
			<DocumentsGrid
				docs={documentList.docs}
				loading={showSkeleton}
				{filtered}
				folderId={filter.folder}
				{emptyText}
				before={subfolders.length > 0 ? subfolderTiles : undefined}
				{mimeIcon}
				{formatSize}
				{truncateFilename}
				onRetry={retryProcessing}
				onOpenArchive={openArchive}
				onOpenContextMenu={openContextMenu}
				onDownloadArchive={downloadArchive}
				onDownloadOriginal={downloadOriginal}
				onDelete={promptDelete}
				onMove={(doc) => mover?.open(doc)}
				onSelectTag={addTag}
				onClearFilter={() => setFilter({ ...placeOf(filter), sort: filter.sort })}
			/>
		{/if}
	</div>
{/if}

<DocumentContextMenu
	state={ctxMenu}
	onClose={closeContextMenu}
	onOpenArchive={openArchive}
	onMove={(doc) => mover?.open(doc)}
	onDownloadArchive={downloadArchive}
	onDownloadOriginal={downloadOriginal}
	onOpenInfo={openInfo}
	onDelete={promptDeleteFromContext}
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
