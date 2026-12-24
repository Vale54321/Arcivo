<script lang="ts">
	import { LayoutGrid, LayoutList } from '@lucide/svelte';
	import { Header } from '@arcivo/ui-components';

	type ViewMode = 'list' | 'grid';

	let {
		title = 'Dokumente',
		description,
		viewMode,
		onSetViewMode
	}: {
		title?: string;
		/** Left out while nothing is known, for example after an error. */
		description?: string;
		viewMode: ViewMode;
		onSetViewMode: (mode: ViewMode) => void;
	} = $props();
</script>

<div class="mb-5 flex items-center justify-between gap-4">
	<Header level={1} {title} {description} class="!mb-0 min-w-0 break-words" />
	<div
		class="flex shrink-0 items-center gap-1 rounded-lg border border-neutral-200 bg-neutral-50 p-1 dark:border-neutral-800 dark:bg-neutral-900"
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
