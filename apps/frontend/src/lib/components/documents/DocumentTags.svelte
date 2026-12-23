<script lang="ts">
	import type { DocumentTag } from '$lib/api';
	import TagChip from '$lib/components/tags/TagChip.svelte';

	let {
		tags,
		max = 2,
		onSelect
	}: { tags: DocumentTag[]; max?: number; onSelect?: (tag: DocumentTag) => void } = $props();

	// "+1" takes as much space as the tag it would hide.
	let shown = $derived(tags.length <= max + 1 ? tags : tags.slice(0, max));
	let hidden = $derived(tags.slice(shown.length));
</script>

<span class="flex min-w-0 flex-wrap items-center gap-1" data-testid="document-tags">
	{#each shown as tag (tag.id)}
		<TagChip {tag} onSelect={onSelect && (() => onSelect(tag))} />
	{/each}
	{#if hidden.length > 0}
		<span
			class="text-[11px] font-medium text-neutral-500 dark:text-neutral-400"
			title={hidden.map(({ name }) => name).join(', ')}>+{hidden.length}</span
		>
	{/if}
</span>
