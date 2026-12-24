<script lang="ts">
	import { ApiError, type Tag, type TagColor } from '$lib/api';
	import { Button, Input, Modal } from '@arcivo/ui-components';
	import { tagsState } from '$lib/state/tags.svelte';
	import TagChip from './TagChip.svelte';
	import ColorPicker from './ColorPicker.svelte';
	import { suggestTagColor } from './tag-colors';

	/** Mount it to open the dialog. Without a tag it creates a new one. */
	let { tag, onClose }: { tag: Tag | null; onClose: () => void } = $props();

	const uid = $props.id();
	// The dialog edits a copy of the tag it was opened with.
	// svelte-ignore state_referenced_locally
	const initial = tag;
	let name = $state(initial?.name ?? '');
	let color = $state<TagColor>(initial?.color ?? suggestTagColor(tagsState.all));
	let description = $state(initial?.description ?? '');
	let saving = $state(false);
	let nameError = $state('');
	let error = $state('');

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (saving) return;
		nameError = name.trim() ? '' : 'Gib einen Namen ein.';
		error = '';
		if (nameError) return;

		saving = true;
		const input = { name: name.trim(), color, description: description.trim() || null };
		try {
			await (initial ? tagsState.update(initial.id, input) : tagsState.create(input));
			onClose();
		} catch (cause) {
			if (cause instanceof ApiError && cause.status === 409) {
				nameError = 'Diesen Tag gibt es schon.';
			} else {
				error = 'Der Tag konnte nicht gespeichert werden.';
			}
		} finally {
			saving = false;
		}
	}
</script>

<Modal
	open
	{onClose}
	title={initial ? 'Tag bearbeiten' : 'Neuer Tag'}
	dismissOnEscape={!saving}
	dismissOnBackdrop={!saving}
>
	<form id="{uid}-form" onsubmit={save} class="flex flex-col gap-5" novalidate>
		<!-- svelte-ignore a11y_autofocus -->
		<Input
			id="{uid}-name"
			label="Name"
			bind:value={name}
			error={nameError}
			maxlength={50}
			autocomplete="off"
			autofocus
		/>
		<ColorPicker bind:color />
		<Input
			id="{uid}-description"
			label="Beschreibung"
			hint="Optional. Wofür verwendest du diesen Tag?"
			bind:value={description}
			maxlength={200}
			autocomplete="off"
		/>
		<div class="flex items-center gap-3 text-sm text-neutral-500 dark:text-neutral-400">
			<span>Vorschau</span>
			<TagChip tag={{ name: name.trim() || 'Name', color }} size="md" />
		</div>
		{#if error}
			<p role="alert" class="text-sm text-red-600 dark:text-red-400">{error}</p>
		{/if}
	</form>

	{#snippet footer()}
		<Button variant="secondary" onclick={onClose} disabled={saving}>Abbrechen</Button>
		<Button variant="primary" type="submit" form="{uid}-form" loading={saving}>
			{initial ? 'Speichern' : 'Erstellen'}
		</Button>
	{/snippet}
</Modal>
