<script lang="ts">
	import { untrack } from 'svelte';
	import { documentFilterToParams } from '@arcivo/api-contracts';
	import { api, type DocumentFilter, type DocumentYear } from '$lib/api';
	import { documentList } from '$lib/state/document-list.svelte';
	import { selectedYear, withYear } from './folder';

	/** The dividers of a folder. They come from the dates of the documents in it. */
	let { filter, onChange }: { filter: DocumentFilter; onChange: (filter: DocumentFilter) => void } =
		$props();

	let years = $state.raw<DocumentYear[]>([]);
	let selected = $derived(selectedYear(filter));
	let folderFilter = $derived({ ...withYear(filter, undefined), sort: undefined });
	let folderKey = $derived(documentFilterToParams(folderFilter).toString());
	// A year that has just become empty must not leave the user without a way back.
	let shown = $derived(years.length > 1 || selected !== undefined);

	$effect(() => {
		void folderKey;
		// An upload or a deletion changes the years.
		void documentList.total;
		let outdated = false;
		untrack(() => api.getDocumentYears(folderFilter)).then(
			(result) => {
				if (!outdated) years = result;
			},
			(error) => console.error('Jahre nicht geladen:', error)
		);
		return () => (outdated = true);
	});
</script>

{#snippet tab(label: string, year: number | undefined, count?: number)}
	{@const active = selected === year}
	<button
		type="button"
		aria-pressed={active}
		onclick={() => onChange(withYear(filter, year))}
		class="-mb-px shrink-0 cursor-pointer rounded-t-lg border px-3.5 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-inset {active
			? 'border-neutral-300 border-b-white bg-white font-semibold text-neutral-900 dark:border-neutral-700 dark:border-b-neutral-950 dark:bg-neutral-950 dark:text-neutral-100'
			: 'border-transparent text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100'}"
	>
		{label}
		{#if count !== undefined}
			<span class="ml-1 text-xs font-normal tabular-nums opacity-70">{count}</span>
		{/if}
	</button>
{/snippet}

{#if shown}
	<div
		role="group"
		aria-label="Jahre in diesem Ordner"
		class="mb-4 flex shrink-0 gap-1 overflow-x-auto overflow-y-hidden border-b border-neutral-300 dark:border-neutral-700"
	>
		{@render tab('Alle Jahre', undefined)}
		{#each years as { year, documentCount } (year)}
			{@render tab(String(year), year, documentCount)}
		{/each}
	</div>
{/if}
