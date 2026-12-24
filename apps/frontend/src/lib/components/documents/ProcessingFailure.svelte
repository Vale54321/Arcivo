<script lang="ts">
	import { RotateCw, TriangleAlert } from '@lucide/svelte';
	import type { Document } from '$lib/api';
	import { describeFailure, displayTitle } from './document-formatters';

	let {
		doc,
		onRetry,
		class: className = ''
	}: { doc: Document; onRetry: (doc: Document) => void; class?: string } = $props();
</script>

{#if doc.processingState === 'failed'}
	<div
		class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-red-700 dark:text-red-400 {className}"
	>
		<span class="flex items-start gap-1">
			<TriangleAlert size={14} class="mt-px shrink-0" aria-hidden="true" />
			{describeFailure(doc.failedSteps)}
		</span>
		<button
			type="button"
			onclick={(event) => {
				// In the list, a click on the row opens the document.
				event.stopPropagation();
				onRetry(doc);
			}}
			aria-label={`${displayTitle(doc)} erneut verarbeiten`}
			class="inline-flex cursor-pointer items-center gap-1 rounded font-medium underline underline-offset-2 outline-none hover:text-red-900 focus-visible:ring-2 focus-visible:ring-red-500 dark:hover:text-red-200 touch:min-h-9"
		>
			<RotateCw size={12} aria-hidden="true" />
			Erneut versuchen
		</button>
	</div>
{/if}
