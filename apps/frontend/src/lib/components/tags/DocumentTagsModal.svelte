<script lang="ts">
	import { onMount } from 'svelte';
	import { Button, Modal } from '@arcivo/ui-components';
	import { api, type Document, type DocumentDetails, type DocumentTag } from '$lib/api';
	import { displayTitle } from '$lib/components/documents/document-formatters';
	import { loadSavedDocument } from '$lib/components/documents/metadata-autosave.svelte';
	import TagPicker from './TagPicker.svelte';

	/** Mount it to change the tags of a document without opening its details. */
	let {
		doc,
		onSaved,
		onClose
	}: { doc: Document; onSaved: (doc: DocumentDetails) => void; onClose: () => void } = $props();

	const uid = $props.id();
	// svelte-ignore state_referenced_locally
	const initial = doc;
	let tags = $state.raw<DocumentTag[]>(initial.tags);
	let text = $state('');
	let saving = $state(false);
	let error = $state('');

	onMount(() => {
		// Only for the suggestions, so the dialog also works without it.
		void loadSavedDocument(initial.id)
			.then(({ textContent }) => (text = textContent ?? ''))
			.catch(() => undefined);
	});

	async function save() {
		saving = true;
		error = '';
		try {
			onSaved(await api.updateDocument(initial.id, { tagIds: tags.map(({ id }) => id) }));
			onClose();
		} catch {
			error = 'Die Tags konnten nicht gespeichert werden.';
		} finally {
			saving = false;
		}
	}
</script>

<!-- With the fixed height the buttons stay in place when the list of tags closes.
     Otherwise they move away during the click that closes it. -->
<Modal
	contentClass="min-h-80"
	open
	{onClose}
	title="Worum geht es?"
	dismissOnEscape={!saving}
	dismissOnBackdrop={!saving}
>
	<label for="{uid}-tags" class="text-sm break-words text-neutral-600 dark:text-neutral-300">
		Tags für „{displayTitle(initial)}“
	</label>
	<TagPicker id="{uid}-tags" selected={tags} onChange={(next) => (tags = next)} {text} />
	{#if error}
		<p role="alert" class="text-sm text-red-600 dark:text-red-400">{error}</p>
	{/if}

	{#snippet footer()}
		<Button variant="secondary" onclick={onClose} disabled={saving}>Abbrechen</Button>
		<Button variant="primary" onclick={() => void save()} loading={saving}>Speichern</Button>
	{/snippet}
</Modal>
