<script lang="ts">
	import {
		ArrowDown,
		ArrowUp,
		Archive,
		Plus,
		Download,
		EllipsisVertical,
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
		onSort,
		mimeIcon,
		mimeLabel,
		formatSize,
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
		onSort: (sort: DocumentSort) => void;
		mimeIcon: (mimeType: string) => typeof FileIcon;
		mimeLabel: (mimeType: string) => string;
		formatSize: (bytes: number) => string;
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

	/** The first click sorts names upwards, but shows the newest and largest documents first. */
	function toggleSort(column: 'title' | 'size' | 'date') {
		if (sort === `${column}-desc`) onSort(`${column}-asc`);
		else if (sort === `${column}-asc`) onSort(`${column}-desc`);
		else onSort(column === 'title' ? 'title-asc' : `${column}-desc`);
	}
</script>

{#snippet sortable(label: string, column: 'title' | 'size' | 'date')}
	<button
		type="button"
		onclick={() => toggleSort(column)}
		title={`Nach ${label} sortieren`}
		class="inline-flex cursor-pointer items-center gap-1 rounded tracking-wider uppercase outline-none hover:text-neutral-700 focus-visible:ring-2 focus-visible:ring-red-500 dark:hover:text-neutral-200"
	>
		{label}
		{#if sort === `${column}-asc`}
			<ArrowUp size={12} aria-hidden="true" />
		{:else if sort === `${column}-desc`}
			<ArrowDown size={12} aria-hidden="true" />
		{/if}
	</button>
{/snippet}

<div
	class="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900"
>
	<table class="flex min-h-0 w-full flex-1 table-fixed flex-col text-sm">
		<thead class="block w-full">
			<tr
				class="flex border-b border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900"
			>
				<th
					class="w-14 shrink-0 px-4 py-3 text-left text-xs font-medium tracking-wider text-neutral-400 uppercase dark:text-neutral-500"
				></th>
				<th
					class="min-w-0 flex-1 px-4 py-3 text-left text-xs font-medium tracking-wider text-neutral-400 uppercase dark:text-neutral-500"
					aria-sort={sort === 'title-asc'
						? 'ascending'
						: sort === 'title-desc'
							? 'descending'
							: undefined}>{@render sortable('Name', 'title')}</th
				>
				<th
					class="w-28 shrink-0 px-4 py-3 text-left text-xs font-medium tracking-wider text-neutral-400 uppercase max-sm:hidden dark:text-neutral-500"
					>Typ</th
				>
				<th
					class="w-24 shrink-0 px-4 py-3 text-left text-xs font-medium tracking-wider text-neutral-400 uppercase max-sm:hidden dark:text-neutral-500"
					aria-sort={sort === 'size-asc'
						? 'ascending'
						: sort === 'size-desc'
							? 'descending'
							: undefined}>{@render sortable('Größe', 'size')}</th
				>
				<th
					class="w-36 shrink-0 px-4 py-3 text-left text-xs font-medium tracking-wider text-neutral-400 uppercase max-sm:hidden dark:text-neutral-500"
					aria-sort={sort === 'date-asc'
						? 'ascending'
						: sort === 'date-desc'
							? 'descending'
							: undefined}>{@render sortable('Datum', 'date')}</th
				>
				<th class="w-24 shrink-0 px-4 py-3 touch:w-13"></th>
			</tr>
		</thead>
		<tbody
			class="block min-h-0 w-full flex-1 overflow-y-auto"
			data-document-scroller
			{@attach rememberScroll}
		>
			{#if loading}
				{#each [1, 2, 3] as row (row)}
					<tr class="flex items-center border-b border-neutral-100 dark:border-neutral-800/60">
						<td class="w-14 shrink-0 px-4 py-3"
							><div
								class="h-9 w-9 animate-pulse rounded-md bg-neutral-100 dark:bg-neutral-800"
							></div></td
						>
						<td class="min-w-0 flex-1 px-4 py-3"
							><div
								class="h-3.5 w-48 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800"
							></div></td
						>
						<td class="w-28 shrink-0 px-4 py-3 max-sm:hidden"
							><div
								class="h-3.5 w-12 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800"
							></div></td
						>
						<td class="w-24 shrink-0 px-4 py-3 max-sm:hidden"
							><div
								class="h-3.5 w-14 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800"
							></div></td
						>
						<td class="w-36 shrink-0 px-4 py-3 max-sm:hidden"
							><div
								class="h-3.5 w-20 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800"
							></div></td
						>
						<td class="w-24 shrink-0 px-4 py-3 touch:w-13"></td>
					</tr>
				{/each}
			{:else if docs.length === 0}
				<tr class="flex">
					<td class="flex-1 px-4 py-16 text-center text-sm text-neutral-400">
						{#if filtered}
							<p class="mb-4">Kein Dokument passt zu diesem Filter.</p>
							<Button onclick={onClearFilter}>Alle Dokumente anzeigen</Button>
						{:else}
							Noch keine Dokumente vorhanden.
						{/if}
					</td>
				</tr>
			{:else}
				{#each docs as doc (doc.id)}
					{#if headings.has(doc.id)}
						<tr
							class="block border-b border-neutral-100 bg-neutral-50/70 dark:border-neutral-800/60 dark:bg-neutral-950/40"
						>
							<th
								scope="rowgroup"
								class="block px-4 py-2 text-left text-sm font-semibold text-neutral-700 dark:text-neutral-300"
								>{headings.get(doc.id)}</th
							>
						</tr>
					{/if}
					<tr
						class="group flex cursor-pointer items-center border-b border-neutral-100 transition-colors hover:bg-neutral-50 dark:border-neutral-800/60 dark:hover:bg-neutral-800/40"
						onclick={() => onOpenArchive(doc)}
						oncontextmenu={(e) => onOpenContextMenu(e, doc)}
					>
						<td class="w-14 shrink-0 px-4 py-3">
							{#if doc.hasThumbnail}
								<span
									class="flex h-9 w-9 shrink-0 overflow-hidden rounded-md border border-neutral-200 dark:border-neutral-700"
								>
									<DocumentThumbnail
										documentId={doc.id}
										alt="Vorschau"
										class="h-full w-full object-cover"
									/>
								</span>
							{:else if doc.processingState === 'processing'}
								<span
									class="flex h-9 w-9 items-center justify-center rounded-md bg-neutral-100 text-neutral-400 dark:bg-neutral-800 dark:text-neutral-500"
									title="Vorschau wird erstellt"
								>
									<Spinner size={16} />
								</span>
							{:else if doc.processingState === 'failed'}
								<span
									class="flex h-9 w-9 items-center justify-center rounded-md bg-red-50 text-sm font-bold text-red-600 dark:bg-red-950 dark:text-red-400"
									title="Vorschau konnte nicht erstellt werden"
									aria-label="Vorschau konnte nicht erstellt werden">!</span
								>
							{:else}
								{@const Icon = mimeIcon(doc.mimeType)}
								<span
									class="flex h-9 w-9 items-center justify-center rounded-md bg-neutral-100 text-neutral-400 dark:bg-neutral-800 dark:text-neutral-500"
								>
									<Icon size={16} />
								</span>
							{/if}
						</td>
						<td class="min-w-0 flex-1 px-4 py-3">
							<p
								class="truncate font-medium text-neutral-800 dark:text-neutral-200"
								title={displayTitle(doc)}
							>
								{displayTitle(doc)}
							</p>
							<!-- Replaces the columns that small screens have no space for. -->
							<p class="truncate text-xs text-neutral-500 sm:hidden">
								{mimeLabel(doc.mimeType)} · {formatSize(doc.size)} · {displayDate(doc)}
							</p>
							<ProcessingFailure {doc} {onRetry} class="mt-1" />
							{#if doc.tags.length > 0}
								<div class="mt-1">
									<DocumentTags tags={doc.tags} max={4} onSelect={onSelectTag} />
								</div>
							{:else}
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
							{/if}
						</td>
						<td class="w-28 shrink-0 px-4 py-3 max-sm:hidden">
							<span
								class="rounded-md bg-neutral-100 px-2 py-0.5 font-mono text-xs text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400"
							>
								{mimeLabel(doc.mimeType)}
							</span>
						</td>
						<td class="w-24 shrink-0 px-4 py-3 text-neutral-500 max-sm:hidden"
							>{formatSize(doc.size)}</td
						>
						<td class="w-36 shrink-0 px-4 py-3 text-neutral-500 max-sm:hidden"
							>{displayDate(doc)}</td
						>
						<td class="w-24 shrink-0 px-4 py-3 touch:w-13 touch:px-2">
							<div class="hidden touch:block">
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
							<div
								class="flex items-center justify-end gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 touch:hidden"
							>
								<Button
									variant="ghost"
									iconOnly
									size="sm"
									onclick={(e) => {
										e.stopPropagation();
										onDownloadArchive(doc);
									}}
									title="Archivversion herunterladen"
								>
									<Archive size={14} />
								</Button>
								<Button
									variant="ghost"
									iconOnly
									size="sm"
									onclick={(e) => {
										e.stopPropagation();
										onDownloadOriginal(doc);
									}}
									title="Original herunterladen"
								>
									<Download size={14} />
								</Button>
								<Button
									variant="danger-hint"
									iconOnly
									size="sm"
									onclick={(e) => onDelete(doc, e)}
									title="Löschen"
								>
									<Trash2 size={14} />
								</Button>
							</div>
						</td>
					</tr>
				{/each}
				<tr class="block"><td class="block"><LoadMore /></td></tr>
			{/if}
		</tbody>
	</table>
</div>
