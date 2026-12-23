<script lang="ts">
	import { ApiError, type Tag, type TagColor } from '$lib/api';
	import { Button, Input, Modal } from '@arcivo/ui-components';
	import { tagsState } from '$lib/state/tags.svelte';
	import TagChip from './TagChip.svelte';
	import { suggestTagColor, TAG_COLOR_STYLES } from './tag-colors';

	/** Mount it to open the dialog. Without a tag it creates a new one. */
	let { tag, onClose }: { tag: Tag | null; onClose: () => void } = $props();

	const uid = $props.id();
	const colors = Object.entries(TAG_COLOR_STYLES) as [
		TagColor,
		(typeof TAG_COLOR_STYLES)[TagColor]
	][];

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
		<fieldset>
			<legend class="mb-2 text-sm font-medium text-neutral-700 dark:text-neutral-300">Farbe</legend>
			<div class="flex flex-wrap gap-2">
				{#each colors as [value, style] (value)}
					<label class="relative cursor-pointer" title={style.label}>
						<input
							type="radio"
							name="{uid}-color"
							{value}
							bind:group={color}
							aria-label={style.label}
							class="peer absolute inset-0 cursor-pointer opacity-0"
						/>
						<span
							class="block size-8 rounded-full ring-offset-2 ring-offset-white peer-checked:ring-2 peer-checked:ring-neutral-900 peer-focus-visible:ring-2 peer-focus-visible:ring-red-500 dark:ring-offset-neutral-900 dark:peer-checked:ring-neutral-100 {style.dot}"
						></span>
					</label>
				{/each}
			</div>
		</fieldset>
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
