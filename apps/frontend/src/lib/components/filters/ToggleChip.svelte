<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Check } from '@lucide/svelte';

	let {
		pressed,
		onToggle,
		count,
		children
	}: {
		pressed: boolean;
		onToggle: () => void;
		count?: number;
		children: Snippet;
	} = $props();
</script>

<button
	type="button"
	aria-pressed={pressed}
	onclick={onToggle}
	class="inline-flex min-h-8 max-w-full cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-red-500 {pressed
		? 'border-red-600 bg-red-50 font-medium text-red-700 dark:border-red-500 dark:bg-red-950/50 dark:text-red-300'
		: 'border-neutral-300 text-neutral-700 hover:border-neutral-400 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:border-neutral-600 dark:hover:bg-neutral-800'}"
>
	{#if pressed}<Check size={13} strokeWidth={2.5} class="shrink-0" aria-hidden="true" />{/if}
	<span class="flex min-w-0 items-center gap-1.5">{@render children()}</span>
	{#if count !== undefined}
		<span class="text-xs tabular-nums opacity-60" aria-hidden="true">{count}</span>
	{/if}
</button>
