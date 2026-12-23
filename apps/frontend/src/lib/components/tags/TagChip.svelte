<script lang="ts">
	import { X } from '@lucide/svelte';
	import type { DocumentTag } from '$lib/api';
	import { TAG_COLOR_STYLES } from './tag-colors';

	let {
		tag,
		size = 'sm',
		onRemove,
		onSelect
	}: {
		tag: Pick<DocumentTag, 'name' | 'color'>;
		size?: 'sm' | 'md';
		onRemove?: () => void;
		/** Makes the name a button. */
		onSelect?: () => void;
	} = $props();
</script>

<span
	class="inline-flex max-w-full min-w-0 items-center gap-1 rounded-full font-medium {size === 'sm'
		? 'px-2 py-0.5 text-[11px] leading-4'
		: 'px-2.5 py-1 text-xs'} {TAG_COLOR_STYLES[tag.color].chip}"
>
	{#if onSelect}
		<button
			type="button"
			onclick={(event) => {
				// The document behind the tag must not open.
				event.stopPropagation();
				onSelect();
			}}
			title={`Nach „${tag.name}“ filtern`}
			class="cursor-pointer truncate rounded-sm underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-current"
			>{tag.name}</button
		>
	{:else}
		<span class="truncate" title={tag.name}>{tag.name}</span>
	{/if}
	{#if onRemove}
		<button
			type="button"
			onclick={onRemove}
			aria-label={`Tag „${tag.name}“ entfernen`}
			class="-my-1 -mr-1.5 flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full opacity-60 outline-none hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-current"
		>
			<X size={12} strokeWidth={2.5} />
		</button>
	{/if}
</span>
