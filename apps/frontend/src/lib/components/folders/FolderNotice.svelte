<script lang="ts">
	import { AlertCircle, FolderCheck, X } from '@lucide/svelte';
	import { Button } from '@arcivo/ui-components';
	import { fade } from 'svelte/transition';
	import { folders } from '$lib/state/folders.svelte';

	let notice = $derived(folders.notice);
</script>

<!-- Always there, because screen readers only announce changes of a known region. -->
<div
	role="status"
	class="fixed bottom-5 left-1/2 z-50 w-[calc(100%-2.5rem)] max-w-md -translate-x-1/2 empty:hidden"
>
	{#if notice}
		<div
			transition:fade={{ duration: 150 }}
			class="flex items-center gap-3 rounded-xl bg-neutral-900 py-2 pr-2 pl-4 text-sm text-white shadow-lg dark:bg-neutral-100 dark:text-neutral-900"
		>
			{#if notice.failed}
				<AlertCircle size={16} class="shrink-0" aria-hidden="true" />
			{:else}
				<FolderCheck size={16} class="shrink-0" aria-hidden="true" />
			{/if}
			<span class="min-w-0 flex-1 break-words">{notice.text}</span>
			{#if notice.undo}
				<button
					type="button"
					onclick={notice.undo}
					class="min-h-9 cursor-pointer rounded px-2 font-semibold underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-current"
				>
					Rückgängig
				</button>
			{/if}
			<Button
				variant="ghost"
				iconOnly
				onclick={() => folders.closeNotice()}
				aria-label="Meldung schließen"
				class="!text-current hover:!bg-white/15 dark:hover:!bg-black/10"
			>
				<X size={15} />
			</Button>
		</div>
	{/if}
</div>
