<script lang="ts">
	import { Pin } from '@lucide/svelte';
	import type { Folder } from '$lib/api';
	import { documentsHref } from '$lib/components/filters/document-filter';
	import { foldersState } from '$lib/state/folders.svelte';
	import { FOLDER_COLOR_STYLES } from './folder-colors';
	import { countLabel } from './folder-tree';

	/** A binder with a white label. `compact` is for the folders in a folder. */
	let { folder, compact = false }: { folder: Folder; compact?: boolean } = $props();
</script>

<a
	href={documentsHref({ folder: folder.id })}
	title={folder.name}
	class="group relative flex rounded-lg shadow-sm transition-[filter,box-shadow] outline-none hover:shadow-md hover:brightness-105 focus-visible:ring-2 {FOLDER_COLOR_STYLES[
		folder.color
	].cover} {compact
		? 'min-h-20 p-2 pl-4 focus-visible:ring-neutral-950 focus-visible:ring-inset'
		: 'min-h-36 p-3 pl-6 focus-visible:ring-red-500 focus-visible:ring-offset-2 max-sm:p-2 max-sm:pl-5 dark:focus-visible:ring-offset-neutral-950'}"
>
	<!-- The back of the binder. -->
	<span
		class="absolute inset-y-0 left-0 rounded-l-lg bg-black/15 {compact ? 'w-2' : 'w-3'}"
		aria-hidden="true"
	></span>
	<span
		class="flex min-w-0 flex-1 flex-col self-start rounded-md bg-white shadow-sm {compact
			? 'px-2.5 py-2'
			: 'min-h-20 px-3 py-2.5 max-sm:px-2'}"
	>
		<span class="flex items-start gap-1.5">
			<span
				lang="de"
				class="line-clamp-2 min-w-0 flex-1 font-semibold break-words hyphens-auto text-neutral-900 {compact
					? 'text-sm'
					: 'text-base leading-snug max-sm:text-sm'}">{folder.name}</span
			>
			{#if folder.pinned}
				<Pin size={14} class="mt-1 shrink-0 text-neutral-500" aria-label="Ganz vorne" />
			{/if}
		</span>
		<span class="mt-auto pt-1 text-sm text-neutral-600"
			>{countLabel(foldersState.documentsWithin(folder.id))}</span
		>
	</span>
</a>
