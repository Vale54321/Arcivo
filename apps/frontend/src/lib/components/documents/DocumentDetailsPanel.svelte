<script lang="ts">
	import { X } from '@lucide/svelte';
	import { Button, Spinner } from '@arcivo/ui-components';
	import type { DocumentDetails } from '$lib/api';
	import DocumentMetadataForm from './DocumentMetadataForm.svelte';
	import { loadSavedDocument } from './metadata-autosave.svelte';

	/** The metadata next to the open document. Use a new instance for every document. */
	let {
		documentId,
		onSaved,
		onClose
	}: {
		documentId: string;
		onSaved: (doc: DocumentDetails) => void;
		onClose: () => void;
	} = $props();

	// Not derived from the prop: every save updates the document in the viewer, and
	// loading it again would replace the form while someone is typing.
	let details = $state.raw(load());

	function load(): Promise<DocumentDetails> {
		return loadSavedDocument(documentId);
	}
</script>

<aside
	aria-label="Dokumentdetails"
	class="absolute inset-0 z-20 flex flex-col bg-white sm:static sm:inset-auto sm:w-96 sm:shrink-0 sm:border-l sm:border-neutral-200 dark:bg-neutral-900 sm:dark:border-neutral-800"
>
	<div
		class="flex shrink-0 items-center justify-between border-b border-neutral-100 px-4 py-2 dark:border-neutral-800/70"
	>
		<h3 class="text-sm font-semibold text-neutral-900 dark:text-neutral-100">Details</h3>
		<button
			type="button"
			onclick={onClose}
			aria-label="Details schließen"
			class="viewer-button compact"
		>
			<X size={16} />
		</button>
	</div>
	<div class="min-h-0 flex-1 overflow-y-auto p-4">
		{#await details}
			<div class="flex justify-center py-10 text-neutral-500 dark:text-neutral-400">
				<Spinner size={18} />
			</div>
		{:then doc}
			<DocumentMetadataForm {doc} {onSaved} />
		{:catch}
			<div class="flex flex-col items-center gap-4 py-10 text-sm text-neutral-500">
				<p role="alert">Die Details konnten nicht geladen werden.</p>
				<Button onclick={() => (details = load())}>Erneut versuchen</Button>
			</div>
		{/await}
	</div>
</aside>
