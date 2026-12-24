<script lang="ts">
	import {
		Archive,
		Download,
		EllipsisVertical,
		Plus,
		Trash2,
		File as FileIcon
	} from '@lucide/svelte';
	import type { Document, DocumentSort, DocumentTag } from '$lib/api';
	import { rememberScroll } from '$lib/state/document-list.svelte';
	import LoadMore from './LoadMore.svelte';
	import { Button, Spinner } from '@arcivo/ui-components';
	import DocumentThumbnail from './DocumentThumbnail.svelte';
	import ProcessingFailure from './ProcessingFailure.svelte';
	import DocumentTags from './DocumentTags.svelte';
	import { displayDate, displayTitle, monthHeadings } from './document-formatters';

	let {
		docs,
		loading,
		filtered,
		sort,
		mimeIcon,
		formatSize,
		truncateFilename,
		onRetry,
		onOpenArchive,
		onOpenContextMenu,
		onDownloadArchive,
		onDownloadOriginal,
		onDelete,
		onEditTags,
		onSelectTag,
		onClearFilter
	}: {
		docs: Document[];
		loading: boolean;
		filtered: boolean;
		sort: DocumentSort;
		mimeIcon: (mimeType: string) => typeof FileIcon;
		formatSize: (bytes: number) => string;
		truncateFilename: (name: string, maxLength?: number) => string;
		onRetry: (doc: Document) => void;
		onOpenArchive: (doc: Document) => void;
		onOpenContextMenu: (e: MouseEvent, doc: Document) => void;
		onDownloadArchive: (doc: Document) => void;
		onDownloadOriginal: (doc: Document) => void;
		onDelete: (doc: Document, e: MouseEvent) => void;
		onEditTags: (doc: Document) => void;
		onSelectTag: (tag: DocumentTag) => void;
		onClearFilter: () => void;
	} = $props();

	let headings = $derived(monthHeadings(docs, sort));
</script>

<div class="flex-1 overflow-y-auto" data-document-scroller {@attach rememberScroll}>
	{#if loading}
		<div class="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
			{#each [1, 2, 3, 4, 5, 6, 7, 8] as card (card)}
				<div
					class="rounded-xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900"
				>
					<div
						class="mb-3 aspect-square w-full animate-pulse rounded-lg bg-neutral-100 dark:bg-neutral-800"
					></div>
					<div
						class="mb-2 h-3.5 w-3/4 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800"
					></div>
					<div class="h-3 w-1/2 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800"></div>
				</div>
			{/each}
		</div>
	{:else if docs.length === 0}
		<div
			class="rounded-xl border border-neutral-200 bg-white px-4 py-16 text-center text-sm text-neutral-400 dark:border-neutral-800 dark:bg-neutral-900"
		>
			{#if filtered}
				<p class="mb-4">Kein Dokument passt zu diesem Filter.</p>
				<Button onclick={onClearFilter}>Alle Dokumente anzeigen</Button>
			{:else}
				Noch keine Dokumente vorhanden.
			{/if}
		</div>
	{:else}
		<div class="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
			{#each docs as doc (doc.id)}
				{#if headings.has(doc.id)}
					<h2
						class="col-span-full mt-3 text-sm font-semibold text-neutral-700 first:mt-0 dark:text-neutral-300"
					>
						{headings.get(doc.id)}
					</h2>
				{/if}
				<div
					role="listitem"
					class="group relative rounded-xl border border-neutral-200 bg-white p-3 transition-colors hover:border-neutral-300 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-700 dark:hover:bg-neutral-800/60"
					oncontextmenu={(e) => onOpenContextMenu(e, doc)}
				>
					<button
						class="mb-3 block w-full cursor-pointer overflow-hidden rounded-lg border border-neutral-100 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-800"
						onclick={() => onOpenArchive(doc)}
						title="Archivversion öffnen"
					>
						{#if doc.hasThumbnail}
							<DocumentThumbnail documentId={doc.id} class="aspect-square w-full object-cover" />
						{:else if doc.processingState === 'processing'}
							<div
								class="flex aspect-square w-full items-center justify-center text-neutral-400 dark:text-neutral-500"
								title="Vorschau wird erstellt"
							>
								<Spinner size={24} />
							</div>
						{:else if doc.processingState === 'failed'}
							<div
								class="flex aspect-square w-full items-center justify-center"
								title="Vorschau konnte nicht erstellt werden"
							>
								<span
									class="flex h-7 w-7 items-center justify-center rounded-full bg-red-100 text-base font-bold text-red-600 dark:bg-red-950 dark:text-red-400"
									aria-label="Vorschau konnte nicht erstellt werden">!</span
								>
							</div>
						{:else}
							{@const Icon = mimeIcon(doc.mimeType)}
							<div
								class="flex aspect-square w-full items-center justify-center text-neutral-300 dark:text-neutral-600"
							>
								<Icon size={36} />
							</div>
						{/if}
					</button>
					<div class="flex items-start">
						<div class="min-w-0 flex-1">
							<p
								class="line-clamp-2 text-sm font-medium break-words text-neutral-800 dark:text-neutral-200"
								title={displayTitle(doc)}
							>
								{doc.title ?? truncateFilename(doc.name)}
							</p>
							<p class="mt-0.5 text-xs text-neutral-400">
								{formatSize(doc.size)} · {displayDate(doc)}
							</p>
						</div>
						<div class="-mr-2 hidden touch:block">
							<Button
								variant="ghost"
								iconOnly
								onclick={(e) => onOpenContextMenu(e, doc)}
								aria-label={`Aktionen für ${displayTitle(doc)}`}
								aria-haspopup="menu"
							>
								<EllipsisVertical size={18} />
							</Button>
						</div>
					</div>
					<ProcessingFailure {doc} {onRetry} class="mt-2" />
					{#if doc.tags.length > 0}
						<div class="mt-2"><DocumentTags tags={doc.tags} onSelect={onSelectTag} /></div>
					{:else}
						<div class="mt-1.5">
							<button
								type="button"
								onclick={(event) => {
									event.stopPropagation();
									onEditTags(doc);
								}}
								aria-label={`Tag für „${displayTitle(doc)}“ wählen`}
								class="inline-flex min-h-6 cursor-pointer items-center gap-1 rounded text-xs font-medium text-neutral-500 outline-none hover:text-neutral-900 hover:underline focus-visible:ring-2 focus-visible:ring-red-500 dark:text-neutral-400 dark:hover:text-neutral-100"
							>
								<Plus size={13} aria-hidden="true" /> Tag
							</button>
						</div>
					{/if}
					<div
						class="mt-2 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 touch:hidden"
					>
						<Button
							variant="ghost"
							iconOnly
							size="sm"
							onclick={() => onDownloadArchive(doc)}
							title="Archivversion herunterladen"
						>
							<Archive size={13} />
						</Button>
						<Button
							variant="ghost"
							iconOnly
							size="sm"
							onclick={() => onDownloadOriginal(doc)}
							title="Original herunterladen"
						>
							<Download size={13} />
						</Button>
						<Button
							variant="danger-hint"
							iconOnly
							size="sm"
							onclick={(e) => onDelete(doc, e)}
							title="Löschen"
						>
							<Trash2 size={13} />
						</Button>
					</div>
				</div>
			{/each}
		</div>
		<LoadMore />
	{/if}
</div>
