<script lang="ts">
	import type { DocumentFilter, DocumentTagCounts, Tag } from '$lib/api';
	import { tagsState } from '$lib/state/tags.svelte';
	import { TAG_COLOR_STYLES } from './tag-colors';

	/** More tags than this are hidden at first. */
	const FEW_TAGS = 10;

	/**
	 * Leads from many documents to a few. After a tag is chosen, only the tags that
	 * its documents have as well are left, so nobody has to build a structure.
	 */
	let {
		filter,
		counts,
		total,
		onChange
	}: {
		filter: DocumentFilter;
		counts: DocumentTagCounts | null;
		total: number;
		onChange: (filter: DocumentFilter) => void;
	} = $props();

	let showAll = $state(false);
	let selected = $derived(filter.tags ?? []);
	let entries = $derived.by(() => {
		// With "one of these tags", another tag would find more instead of less.
		if (!counts || filter.tagMode === 'any') return [];
		return counts.tags.flatMap(({ id, count }) => {
			const tag = tagsState.find(id);
			// A tag that all documents have does not narrow anything down.
			const useful = !selected.includes(id) && (selected.length === 0 || count < total);
			return tag && useful ? [{ tag, count }] : [];
		});
	});
	let shown = $derived(showAll ? entries : entries.slice(0, FEW_TAGS));
	let untagged = $derived(selected.length === 0 && !filter.untagged ? (counts?.untagged ?? 0) : 0);

	const chip =
		'inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-red-500 hover:bg-neutral-50 dark:hover:bg-neutral-800';

	function choose(tag: Tag) {
		showAll = false;
		onChange({ ...filter, tags: [...selected, tag.id], untagged: undefined });
	}
</script>

{#if entries.length > 0}
	<section
		aria-label={selected.length > 0 ? 'Weiter eingrenzen' : 'Nach Tag ansehen'}
		class="mb-5 shrink-0"
	>
		{#if selected.length > 0}
			<p class="mb-2 text-sm text-neutral-600 dark:text-neutral-400">Weiter eingrenzen:</p>
		{/if}
		<!-- On phones one row that scrolls sideways, to leave space for the documents. -->
		<div
			class="flex gap-2 p-0.5 max-sm:-mx-4 max-sm:overflow-x-auto max-sm:px-4 sm:max-h-48 sm:flex-wrap sm:overflow-y-auto"
		>
			{#each shown as { tag, count } (tag.id)}
				<button
					type="button"
					onclick={() => choose(tag)}
					class="{chip} border-neutral-200 bg-white text-neutral-800 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
				>
					<span
						class="size-2.5 shrink-0 rounded-full {TAG_COLOR_STYLES[tag.color].dot}"
						aria-hidden="true"
					></span>
					<span class="max-w-52 truncate">{tag.name}</span>
					<span class="text-neutral-500 tabular-nums dark:text-neutral-400">{count}</span>
				</button>
			{/each}
			{#if entries.length > FEW_TAGS}
				<button
					type="button"
					aria-expanded={showAll}
					onclick={() => (showAll = !showAll)}
					class="{chip} border-transparent font-medium text-neutral-600 dark:text-neutral-300"
				>
					{showAll ? 'Weniger' : `Alle ${entries.length} Tags`}
				</button>
			{/if}
			{#if untagged > 0}
				<button
					type="button"
					onclick={() => onChange({ ...filter, untagged: true })}
					class="{chip} border-dashed border-neutral-300 text-neutral-600 dark:border-neutral-600 dark:text-neutral-300"
				>
					Ohne Tag
					<span class="tabular-nums">{untagged}</span>
				</button>
			{/if}
		</div>
	</section>
{/if}
