<script lang="ts">
	import { onDestroy } from 'svelte';
	import { Check, CircleAlert, Plus, X } from '@lucide/svelte';
	import { Button, Input, Spinner } from '@arcivo/ui-components';
	import type { DocumentCustomField, DocumentDetails, DocumentTag } from '$lib/api';
	import TagPicker from '$lib/components/tags/TagPicker.svelte';
	import { foldersState } from '$lib/state/folders.svelte';
	import { MetadataAutosave } from './metadata-autosave.svelte';
	import { suggestDates } from './metadata-suggestions';

	/** Use a new instance (`{#key doc.id}`) for every document. */
	let { doc, onSaved }: { doc: DocumentDetails; onSaved: (doc: DocumentDetails) => void } =
		$props();

	const uid = $props.id();
	// Saving changes `doc`. The fields keep their own state, so that a response
	// does not replace what was typed in the meantime.
	// svelte-ignore state_referenced_locally
	const initial = doc;
	const autosave = new MetadataAutosave(initial.id, (saved) => {
		if (saved.folderId !== savedFolderId) void foldersState.load();
		savedFolderId = saved.folderId;
		onSaved(saved);
	});

	let folderId = $state(initial.folderId);
	let savedFolderId = initial.folderId;
	let title = $state(initial.title ?? '');
	let documentDate = $state(initial.documentDate ?? '');
	let notes = $state(initial.notes ?? '');
	let tags = $state.raw<DocumentTag[]>(initial.tags);
	let nextKey = 0;
	const toRow = (field: DocumentCustomField) => ({ ...field, key: nextKey++ });
	let fields = $state(initial.customFields.map(toRow));

	const MAX_FIELDS = 50;
	let text = $derived(doc.textContent ?? '');
	let dateSuggestions = $derived(suggestDates(text).filter((date) => date !== documentDate));

	onDestroy(() => void autosave.flush());

	function onDateInput(event: Event) {
		// While the year is typed, the browser reports dates such as 0002-03-01.
		if (!(event.currentTarget as HTMLInputElement).validity.valid) return;
		autosave.changeSoon({ documentDate: documentDate || null });
	}

	function setDate(date: string) {
		documentDate = date;
		autosave.changeNow({ documentDate: date });
	}

	function setFolder(value: string) {
		folderId = value || null;
		autosave.changeNow({ folderId });
	}

	function setTags(next: DocumentTag[]) {
		tags = next;
		autosave.changeNow({ tagIds: next.map(({ id }) => id) });
	}

	function saveFields() {
		autosave.changeSoon({
			customFields: fields
				.filter(({ name }) => name.trim())
				.map(({ name, value }) => ({ name: name.trim(), value: value.trim() }))
		});
	}

	function removeField(key: number) {
		fields = fields.filter((field) => field.key !== key);
		saveFields();
	}

	function formatDate(date: string): string {
		return new Date(`${date}T00:00`).toLocaleDateString('de-DE');
	}

	function onBeforeUnload(event: BeforeUnloadEvent) {
		if (autosave.hasUnsavedChanges) event.preventDefault();
	}
</script>

<svelte:window onbeforeunload={onBeforeUnload} />
<svelte:document
	onvisibilitychange={() => {
		if (document.visibilityState === 'hidden') void autosave.flush();
	}}
/>

<form
	class="flex flex-col gap-5"
	onsubmit={(event) => {
		event.preventDefault();
		void autosave.flush();
	}}
>
	<Input
		id="{uid}-title"
		label="Titel"
		bind:value={title}
		oninput={() => autosave.changeSoon({ title: title.trim() || null })}
		placeholder={initial.name}
		maxlength={255}
		autocomplete="off"
	/>

	<div>
		<label
			for="{uid}-folder"
			class="mb-1.5 block text-sm font-medium text-neutral-700 dark:text-neutral-300">Ordner</label
		>
		<select
			id="{uid}-folder"
			value={folderId ?? ''}
			onchange={(event) => setFolder(event.currentTarget.value)}
			class="h-10 w-full cursor-pointer truncate rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-900 outline-none focus-visible:border-red-500 focus-visible:ring-2 focus-visible:ring-red-500/20 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
		>
			<option value="">Nicht einsortiert</option>
			{#each foldersState.tree as { folder } (folder.id)}
				<option value={folder.id}>{foldersState.label(folder.id)}</option>
			{/each}
		</select>
	</div>

	<div>
		<label
			for="{uid}-tags"
			class="mb-1.5 block text-sm font-medium text-neutral-700 dark:text-neutral-300">Tags</label
		>
		<TagPicker id="{uid}-tags" selected={tags} onChange={setTags} {text} />
	</div>

	<div>
		<Input
			id="{uid}-date"
			label="Dokumentdatum"
			type="date"
			min="1000-01-01"
			max="9999-12-31"
			bind:value={documentDate}
			oninput={onDateInput}
		/>
		{#if dateSuggestions.length > 0}
			<div class="mt-2 flex flex-wrap items-center gap-1.5">
				<span class="text-xs text-neutral-500 dark:text-neutral-400">Im Text gefunden:</span>
				{#each dateSuggestions as date (date)}
					<button
						type="button"
						onclick={() => setDate(date)}
						aria-label={`${formatDate(date)} als Dokumentdatum übernehmen`}
						class="cursor-pointer rounded-full border border-dashed border-neutral-300 px-2 py-0.5 text-xs text-neutral-600 tabular-nums transition-colors hover:border-neutral-400 hover:bg-neutral-50 dark:border-neutral-600 dark:text-neutral-300 dark:hover:bg-neutral-800"
						>{formatDate(date)}</button
					>
				{/each}
			</div>
		{/if}
	</div>

	<div>
		<label
			for="{uid}-notes"
			class="mb-1.5 block text-sm font-medium text-neutral-700 dark:text-neutral-300">Notizen</label
		>
		<textarea
			id="{uid}-notes"
			bind:value={notes}
			oninput={() => autosave.changeSoon({ notes: notes.trim() || null })}
			rows="3"
			maxlength={10000}
			placeholder="Was solltest du dir zu diesem Dokument merken?"
			class="field-sizing-content max-h-72 min-h-20 w-full resize-y rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 transition-[border-color,box-shadow] outline-none placeholder:text-neutral-400 focus:border-red-500 focus:ring-2 focus:ring-red-500/20 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:focus:border-red-400 dark:focus:ring-red-400/20"
		></textarea>
	</div>

	<fieldset>
		<legend class="mb-1.5 text-sm font-medium text-neutral-700 dark:text-neutral-300"
			>Eigene Felder</legend
		>
		<div class="flex flex-col gap-2">
			{#each fields as field (field.key)}
				<div>
					<div class="flex items-center gap-2">
						<Input
							variant="bare"
							containerClass="flex-1"
							bind:value={field.name}
							oninput={saveFields}
							placeholder="Name"
							aria-label="Name des Feldes"
							maxlength={100}
							autocomplete="off"
						/>
						<Input
							variant="bare"
							containerClass="flex-1"
							bind:value={field.value}
							oninput={saveFields}
							placeholder="Wert"
							aria-label={field.name ? `Wert von ${field.name}` : 'Wert des Feldes'}
							maxlength={1000}
							autocomplete="off"
						/>
						<Button
							variant="danger-hint"
							iconOnly
							onclick={() => removeField(field.key)}
							aria-label={field.name ? `Feld „${field.name}“ entfernen` : 'Feld entfernen'}
						>
							<X size={15} />
						</Button>
					</div>
					{#if !field.name.trim() && field.value.trim()}
						<p class="mt-1 text-xs text-amber-700 dark:text-amber-400">
							Ohne Namen wird das Feld nicht gespeichert.
						</p>
					{/if}
				</div>
			{/each}
			{#if fields.length < MAX_FIELDS}
				<div>
					<Button
						variant="outline"
						size="sm"
						onclick={() => (fields = [...fields, toRow({ name: '', value: '' })])}
					>
						{#snippet leading()}<Plus size={13} />{/snippet}
						Feld hinzufügen
					</Button>
				</div>
			{/if}
		</div>
	</fieldset>

	<div class="flex h-5 items-center gap-2 text-xs" aria-live="polite">
		{#if autosave.status === 'failed'}
			<CircleAlert size={14} class="text-red-600 dark:text-red-400" />
			<span class="text-red-600 dark:text-red-400">Nicht gespeichert.</span>
			<Button variant="link" size="sm" onclick={() => void autosave.flush()}
				>Erneut versuchen</Button
			>
		{:else if autosave.status === 'pending' || autosave.status === 'saving'}
			<Spinner size={13} />
			<span class="text-neutral-500 dark:text-neutral-400">Wird gespeichert …</span>
		{:else if autosave.status === 'saved'}
			<Check size={14} class="text-green-600 dark:text-green-400" />
			<span class="text-neutral-500 dark:text-neutral-400">Gespeichert</span>
		{:else}
			<span class="text-neutral-500 dark:text-neutral-400"
				>Änderungen werden automatisch gespeichert.</span
			>
		{/if}
	</div>
</form>
