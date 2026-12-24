<script lang="ts">
	import { ApiError, type Folder, type TagColor } from '$lib/api';
	import { Button, Input, Modal, Switch } from '@arcivo/ui-components';
	import ColorPicker from '$lib/components/tags/ColorPicker.svelte';
	import { suggestTagColor } from '$lib/components/tags/tag-colors';
	import { foldersState } from '$lib/state/folders.svelte';

	/** Mount it to open the dialog. Without a folder it creates a new one in `parent`. */
	let {
		folder = null,
		parent = null,
		onClose
	}: { folder?: Folder | null; parent?: Folder | null; onClose: () => void } = $props();

	const uid = $props.id();
	// The dialog edits a copy of the folder it was opened with.
	// svelte-ignore state_referenced_locally
	const initial = folder;
	// svelte-ignore state_referenced_locally
	const container = parent;
	let name = $state(initial?.name ?? '');
	// A folder in another one starts with the same color, so that they look related.
	let color = $state<TagColor>(
		initial?.color ?? container?.color ?? suggestTagColor(foldersState.all)
	);
	let pinned = $state(initial?.pinned ?? false);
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
		const input = { name: name.trim(), color, pinned };
		try {
			await (initial
				? foldersState.update(initial.id, input)
				: foldersState.create({ ...input, parentId: container?.id ?? null }));
			onClose();
		} catch (cause) {
			if (cause instanceof ApiError && cause.status === 409) {
				nameError = 'Diesen Ordner gibt es hier schon.';
			} else {
				error = 'Der Ordner konnte nicht gespeichert werden.';
			}
		} finally {
			saving = false;
		}
	}
</script>

<Modal
	open
	{onClose}
	title={initial
		? 'Ordner bearbeiten'
		: container
			? `Neuer Ordner in „${container.name}“`
			: 'Neuer Ordner'}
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
		<Switch
			label="Ganz vorne zeigen"
			description="Für Ordner, die du oft brauchst."
			bind:checked={pinned}
		/>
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
