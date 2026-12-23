<script lang="ts">
	import { Button, Spinner } from '@arcivo/ui-components';
	import { documentList } from '$lib/state/document-list.svelte';

	/** Loads the next documents shortly before the end of the list is reached. */
	function loadWhenNear(node: HTMLElement): () => void {
		const observer = new IntersectionObserver(
			([entry]) => {
				if (entry.isIntersecting && !documentList.loadMoreFailed) void documentList.loadMore();
			},
			{ root: node.closest('[data-document-scroller]'), rootMargin: '600px' }
		);
		observer.observe(node);
		return () => observer.disconnect();
	}
</script>

{#if documentList.hasMore}
	<!-- Observes again after every page, because the end may still be in sight. -->
	{#key documentList.docs.length}
		<div
			{@attach loadWhenNear}
			class="flex h-16 items-center justify-center gap-3 text-neutral-400"
		>
			{#if documentList.loadingMore}
				<Spinner size={20} />
			{:else}
				{#if documentList.loadMoreFailed}
					<span role="alert" class="text-sm">Das Nachladen hat nicht geklappt.</span>
				{/if}
				<Button size="sm" onclick={() => void documentList.loadMore()}>Mehr laden</Button>
			{/if}
		</div>
	{/key}
{/if}
