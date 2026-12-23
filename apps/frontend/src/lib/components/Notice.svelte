<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		kind: 'error' | 'success' | 'info';
		class?: string;
		children: Snippet;
	}

	let { kind, class: className = '', children }: Props = $props();

	const colors = {
		error: 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300',
		success: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
		info: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300'
	};
</script>

<div
	role={kind === 'error' ? 'alert' : 'status'}
	class="rounded-lg px-3 py-2 text-sm {colors[kind]} {className}"
>
	{@render children()}
</div>
