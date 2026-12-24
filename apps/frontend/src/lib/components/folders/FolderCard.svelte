<script lang="ts">
	import { File as FileIcon, FolderSearch, Pin } from '@lucide/svelte';
	import { acceptsDocuments } from '@arcivo/api-contracts';
	import type { FolderContent } from '$lib/api';
	import DocumentThumbnail from '$lib/components/documents/DocumentThumbnail.svelte';
	import { describeFilter, documentsHref } from '$lib/components/filters/document-filter';
	import { tagsState } from '$lib/state/tags.svelte';
	import { folderColor, onlyTag, type Folder } from './folder';
	import { FOLDER_STYLES } from './folder-colors';

	let { folder, content }: { folder: Folder; content?: FolderContent } = $props();

	// Where the papers stick out of the folder, the newest one in front.
	const PAPERS = [
		'left-1/2 -translate-x-1/2 top-3 z-[3]',
		'left-[8%] top-5 -rotate-6 z-[2]',
		'right-[8%] top-5 rotate-6 z-[1]'
	];

	let style = $derived(FOLDER_STYLES[folderColor(folder, tagsState.all)]);
	let count = $derived(content?.documentCount);
	let papers = $derived(content?.previewIds ?? []);
	let rule = $derived.by(() => {
		// A folder with the name of its tag needs no explanation.
		const tag = tagsState.find(onlyTag(folder) ?? '');
		if (tag?.name.toLowerCase() === folder.name.toLowerCase()) return '';
		return describeFilter(folder.filter, tagsState.loaded ? tagsState.all : [])
			.map(({ label }) => label)
			.join(' · ');
	});
</script>

<a
	href={documentsHref(folder.filter)}
	class="group block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-neutral-900"
>
	<div class="relative h-44 overflow-hidden rounded-xl">
		<div class="absolute top-0 left-0 h-6 w-2/5 rounded-t-xl {style.back}"></div>
		<div class="absolute inset-x-0 top-3 bottom-0 rounded-xl rounded-tl-none {style.back}"></div>
		{#each papers as id, index (id)}
			<div
				class="absolute h-32 w-[46%] overflow-hidden rounded-md border border-black/10 bg-white shadow-sm transition-transform duration-200 group-hover:-translate-y-1.5 motion-reduce:transition-none dark:bg-neutral-900 {PAPERS[
					index
				]}"
			>
				<DocumentThumbnail documentId={id} alt="" class="size-full object-cover object-top" />
			</div>
		{:else}
			{#if count}
				<div
					class="absolute top-5 left-1/2 flex h-28 w-[46%] -translate-x-1/2 justify-center rounded-md bg-white pt-4 text-neutral-300 dark:bg-neutral-900 dark:text-neutral-600"
				>
					<FileIcon size={24} aria-hidden="true" />
				</div>
			{/if}
		{/each}
		<div
			class="absolute inset-x-0 bottom-0 z-10 flex h-20 flex-col justify-center rounded-xl px-3.5 {style.front}"
		>
			<p class="flex items-center gap-1.5 font-semibold">
				<span class="truncate" title={folder.name}>{folder.name}</span>
				{#if !acceptsDocuments(folder.filter)}
					<FolderSearch size={14} class="shrink-0 opacity-60" aria-hidden="true" />
				{/if}
				{#if folder.pinned}
					<Pin size={12} class="ml-auto shrink-0 fill-current opacity-50" aria-hidden="true" />
				{/if}
			</p>
			<p class="truncate text-xs opacity-75">
				{#if count !== undefined}{count} Dokument{count === 1 ? '' : 'e'}{/if}
			</p>
			{#if rule}<p class="truncate text-xs opacity-75" title={rule}>{rule}</p>{/if}
		</div>
	</div>
</a>
