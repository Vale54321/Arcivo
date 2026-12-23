<script lang="ts">
	import { onMount } from 'svelte';
	import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist';
	import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
	import { api, type Document, type DocumentDetails } from '$lib/api';
	import { polyfillReadableStreamAsyncIterator } from '$lib/polyfills/readable-stream-async-iterator';
	import { Spinner } from '@arcivo/ui-components';
	import DocumentDetailsPanel from './DocumentDetailsPanel.svelte';
	import { archiveFilename, displayTitle } from './document-formatters';
	import PdfPage from './pdf-viewer/PdfPage.svelte';
	import PdfSearchPanel from './pdf-viewer/PdfSearchPanel.svelte';
	import PdfViewerError from './pdf-viewer/PdfViewerError.svelte';
	import PdfViewerHeader from './pdf-viewer/PdfViewerHeader.svelte';
	import PdfViewerToolbar from './pdf-viewer/PdfViewerToolbar.svelte';
	import { PdfSearchController } from './pdf-viewer/pdf-search.svelte';
	import type { PdfJs } from './pdf-viewer/pdf-viewer-types';
	import './pdf-viewer/pdf-viewer.css';

	let {
		doc,
		searchQuery,
		onDocumentSaved,
		onClose
	}: {
		doc: Document;
		searchQuery?: string;
		onDocumentSaved: (doc: DocumentDetails) => void;
		onClose: () => void;
	} = $props();

	let pdfjs = $state<PdfJs>();
	let pdfDocument = $state<PDFDocumentProxy>();
	let loadingTask: PDFDocumentLoadingTask | undefined;
	let pdfObjectUrl: string | undefined;

	let pageNumber = $state(1);
	let pageCount = $state(0);
	let zoom = $state(100);
	// The zoom that the page really has while it is fitted to the window.
	let fittedZoom = 100;
	let rotation = $state(0);
	let fitMode = $state<'height' | 'width' | 'custom'>('height');
	let searchOpen = $state(false);
	let detailsOpen = $state(false);
	let loadFailed = $state(false);
	let errorMessage = $state('');

	const search = new PdfSearchController((page) => {
		pageNumber = page;
	});

	function loadSource(): Promise<Blob> {
		return doc.mimeType.toLowerCase() === 'application/pdf'
			? api.downloadOriginal(doc.id)
			: api.downloadArchive(doc.id);
	}

	onMount(() => {
		const previousOverflow = document.body.style.overflow;
		document.body.style.overflow = 'hidden';
		window.addEventListener('wheel', onWheel, { passive: false });
		void loadDocument();

		return () => {
			search.destroy();
			void loadingTask?.destroy();
			if (pdfObjectUrl) URL.revokeObjectURL(pdfObjectUrl);
			window.removeEventListener('wheel', onWheel);
			document.body.style.overflow = previousOverflow;
		};
	});

	async function loadDocument(): Promise<void> {
		try {
			polyfillReadableStreamAsyncIterator();
			const loadedPdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
			loadedPdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
			const source = await loadSource();
			pdfObjectUrl = URL.createObjectURL(source);
			loadingTask = loadedPdfjs.getDocument({ url: pdfObjectUrl });
			const loadedDocument = await loadingTask.promise;

			pdfjs = loadedPdfjs;
			pdfDocument = loadedDocument;
			pageCount = loadedDocument.numPages;

			const initialSearch = searchQuery?.trim() ?? '';
			if (initialSearch) {
				openSearch();
				search.input = initialSearch;
				await search.run(loadedDocument, initialSearch);
			}
		} catch (error) {
			showError(error instanceof Error ? error.message : 'Unbekannter Fehler');
		}
	}

	function setPage(value: number): void {
		pageNumber = Math.min(pageCount, Math.max(1, Math.round(value) || 1));
	}

	function changeZoom(delta: number): void {
		// Continues from the size that is on the screen.
		const current = fitMode === 'custom' ? zoom : fittedZoom;
		// A page fitted to a small window can be below the minimum already.
		const minimum = Math.min(25, current);
		fitMode = 'custom';
		zoom = Math.round(Math.min(300, Math.max(minimum, current + delta)));
	}

	function resetZoom(): void {
		fitMode = 'custom';
		zoom = 100;
	}

	// The search and the details use the same place, so only one of them is open.
	function openSearch(): void {
		if (searchOpen) return;
		searchOpen = true;
		detailsOpen = false;
		// The word from the last time is still in the field.
		if (search.input.trim()) void search.run(pdfDocument, search.input);
	}

	function closeSearch(): void {
		searchOpen = false;
		search.clear();
	}

	function toggleSearch(): void {
		if (searchOpen) closeSearch();
		else openSearch();
	}

	function toggleDetails(): void {
		detailsOpen = !detailsOpen;
		if (detailsOpen && searchOpen) closeSearch();
	}

	function onKeydown(event: KeyboardEvent): void {
		const hasZoomModifier = event.ctrlKey || event.metaKey;
		if (hasZoomModifier && event.key.toLocaleLowerCase() === 'f') {
			event.preventDefault();
			openSearch();
			requestAnimationFrame(() => document.getElementById('arcivo-pdf-search')?.focus());
			return;
		}

		if (hasZoomModifier && (event.key === '+' || event.key === '=')) {
			event.preventDefault();
			changeZoom(25);
			return;
		}

		if (hasZoomModifier && (event.key === '-' || event.key === '_')) {
			event.preventDefault();
			changeZoom(-25);
			return;
		}

		if (hasZoomModifier && event.key === '0') {
			event.preventDefault();
			resetZoom();
			return;
		}

		if (event.key === 'Escape') {
			if (searchOpen) closeSearch();
			else onClose();
		}
	}

	function onWheel(event: WheelEvent): void {
		if (!(event.ctrlKey || event.metaKey) || event.deltaY === 0) return;
		event.preventDefault();
		changeZoom(event.deltaY < 0 ? 10 : -10);
	}

	function openInNewTab(): void {
		window.open(`/documents/${encodeURIComponent(doc.id)}/`, '_blank', 'noopener,noreferrer');
	}

	async function download(): Promise<void> {
		try {
			const source = await loadSource();
			const url = URL.createObjectURL(source);
			const anchor = document.createElement('a');
			anchor.href = url;
			anchor.download = archiveFilename(doc.name);
			anchor.click();
			URL.revokeObjectURL(url);
		} catch (error) {
			showError(error instanceof Error ? error.message : 'Unbekannter Fehler');
		}
	}

	function showError(message: string): void {
		loadFailed = true;
		errorMessage = message;
	}
</script>

<svelte:window onkeydown={onKeydown} />

<div class="fixed inset-0 z-50 bg-black/70 p-2 backdrop-blur-sm sm:p-4">
	<div
		role="dialog"
		aria-modal="true"
		aria-label={`Dokument ${displayTitle(doc)}`}
		class="flex h-full min-h-0 w-full flex-col overflow-hidden rounded-xl border border-neutral-300 bg-white shadow-2xl dark:border-neutral-700 dark:bg-neutral-900"
	>
		<header class="shrink-0 border-b border-neutral-200 dark:border-neutral-800">
			<PdfViewerHeader
				documentName={displayTitle(doc)}
				{detailsOpen}
				onToggleDetails={toggleDetails}
				onOpenInNewTab={openInNewTab}
				onDownload={download}
				{onClose}
			/>
			<PdfViewerToolbar
				{pageNumber}
				{pageCount}
				{zoom}
				fitToWidth={fitMode === 'width'}
				fitToHeight={fitMode === 'height'}
				{searchOpen}
				onSetPage={setPage}
				onChangeZoom={changeZoom}
				onResetZoom={resetZoom}
				onFitToWidth={() => (fitMode = 'width')}
				onRotate={() => (rotation = (rotation + 90) % 360)}
				onToggleSearch={toggleSearch}
			/>
		</header>

		<div class="relative flex min-h-0 flex-1 overflow-hidden">
			{#if loadFailed}
				<PdfViewerError message={errorMessage} onOpenInNewTab={openInNewTab} />
			{:else if pdfjs && pdfDocument}
				<PdfPage
					{pdfjs}
					document={pdfDocument}
					{pageNumber}
					{zoom}
					{rotation}
					{fitMode}
					query={search.query}
					pageTextCache={search.pageTextCache}
					onFit={(value) => (fittedZoom = value)}
					onError={showError}
				/>
			{:else}
				<div
					class="flex min-w-0 flex-1 items-center justify-center bg-neutral-100 dark:bg-neutral-950"
				>
					<div class="flex items-center gap-3 text-sm text-neutral-500 dark:text-neutral-400">
						<Spinner size={18} /><span>PDF wird geladen …</span>
					</div>
				</div>
			{/if}

			{#if searchOpen}
				<PdfSearchPanel
					bind:input={search.input}
					status={search.status}
					results={search.results}
					currentIndex={search.currentIndex}
					onSearch={() => search.schedule(pdfDocument)}
					onClose={toggleSearch}
					onMove={(direction) => search.move(direction)}
					onSelect={(index) => search.select(index)}
				/>
			{:else if detailsOpen}
				<DocumentDetailsPanel
					documentId={doc.id}
					onSaved={onDocumentSaved}
					onClose={toggleDetails}
				/>
			{/if}
		</div>
	</div>
</div>
