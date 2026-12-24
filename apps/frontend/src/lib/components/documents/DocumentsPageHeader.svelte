<script lang="ts">
	import { ChevronLeft, LayoutGrid, LayoutList } from '@lucide/svelte';
	import { resolve } from '$app/paths';
	import { Header } from '@arcivo/ui-components';

	type ViewMode = 'list' | 'grid';

	let {
		folderName,
		description,
		viewMode,
		onSetViewMode
	}: {
		/** The open folder, which takes the place of the title. */
		folderName?: string;
		/** Left out while nothing is known, for example after an error. */
		description?: string;
		viewMode: ViewMode;
		onSetViewMode: (mode: ViewMode) => void;
	} = $props();
</script>

<div class="mb-5 flex items-end justify-between gap-4">
	<div class="min-w-0">
		{#if folderName}
			<a
				href={resolve('/folders')}
				class="mb-1 -ml-1 inline-flex min-h-6 items-center gap-0.5 rounded pr-1 text-xs font-medium text-neutral-500 outline-none hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-red-500 dark:text-neutral-400 dark:hover:text-neutral-100"
			>
				<ChevronLeft size={14} aria-hidden="true" />
				Alle Ordner
			</a>
		{/if}
		<Header level={1} title={folderName ?? 'Dokumente'} {description} class="!mb-0" />
	</div>
	<div
		class="flex items-center gap-1 rounded-lg border border-neutral-200 bg-neutral-50 p-1 dark:border-neutral-800 dark:bg-neutral-900"
	>
		<button
			onclick={() => onSetViewMode('list')}
			title="Listenansicht"
			class="flex items-center justify-center rounded-md p-1.5 transition-colors
				{viewMode === 'list'
				? 'bg-white text-neutral-900 shadow-sm dark:bg-neutral-700 dark:text-neutral-100'
				: 'text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300'}"
		>
			<LayoutList size={16} />
		</button>
		<button
			onclick={() => onSetViewMode('grid')}
			title="Gitteransicht"
			class="flex items-center justify-center rounded-md p-1.5 transition-colors
				{viewMode === 'grid'
				? 'bg-white text-neutral-900 shadow-sm dark:bg-neutral-700 dark:text-neutral-100'
				: 'text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300'}"
		>
			<LayoutGrid size={16} />
		</button>
	</div>
</div>
