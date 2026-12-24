<script lang="ts">
	import { Button, Input, Modal } from '@arcivo/ui-components';
	import { ApiError, type Tag, type TagColor } from '$lib/api';
	import { suggestTagColor, TAG_COLOR_STYLES } from '$lib/components/tags/tag-colors';
	import { savedSearches } from '$lib/state/saved-searches.svelte';
	import { tagsState } from '$lib/state/tags.svelte';
	import type { Folder } from './folder';

	/** Mount it to open the dialog. */
	let {
		tagOnly = false,
		onCreated,
		onClose
	}: {
		/** For a folder that has to accept a document. */
		tagOnly?: boolean;
		onCreated?: (folder: Folder) => void;
		onClose: () => void;
	} = $props();

	const uid = $props.id();
	const colors = Object.entries(TAG_COLOR_STYLES) as [
		TagColor,
		(typeof TAG_COLOR_STYLES)[TagColor]
	][];
	const KINDS = [
		{
			value: 'tag',
			label: 'Was ich hineinlege',
			hint: 'Der Ordner gehört zu einem Tag. Hineinlegen vergibt den Tag.'
		},
		{
			value: 'text',
			label: 'Alles, worin ein Text vorkommt',
			hint: 'Der Ordner füllt sich selbst, auch mit neuen Dokumenten.'
		}
	] as const;

	let kind = $state<'tag' | 'text'>('tag');
	let name = $state('');
	let text = $state('');
	let color = $state<TagColor>(suggestTagColor(tagsState.all));
	let nameError = $state('');
	let textError = $state('');
	let error = $state('');
	let saving = $state(false);
	let existingTag = $derived(findTag(name));

	const same = (left: string, right: string) => left.toLowerCase() === right.toLowerCase();

	function findTag(tagName: string): Tag | undefined {
		return tagsState.all.find((tag) => same(tag.name, tagName.trim()));
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (saving) return;
		const folderName = name.trim();
		error = '';
		nameError = folderName ? '' : 'Gib einen Namen ein.';
		if (savedSearches.all.some((folder) => same(folder.name, folderName))) {
			nameError = 'Diesen Ordner gibt es schon.';
		}
		textError = kind === 'text' && !text.trim() ? 'Gib einen Text ein.' : '';
		if (nameError || textError) return;

		saving = true;
		try {
			let filter;
			if (kind === 'text') {
				filter = { q: text.trim() };
			} else {
				// The list may not have been loaded yet.
				if (!tagsState.loaded) await tagsState.load();
				const tag = findTag(folderName) ?? (await tagsState.create({ name: folderName, color }));
				filter = { tags: [tag.id] };
			}
			const folder = await savedSearches.create({ name: folderName, filter, pinned: true });
			onClose();
			onCreated?.(folder);
		} catch (cause) {
			if (cause instanceof ApiError && cause.status === 409) {
				nameError = 'Diesen Namen gibt es schon.';
			} else {
				error = 'Der Ordner konnte nicht erstellt werden.';
			}
		} finally {
			saving = false;
		}
	}
</script>

<Modal open {onClose} title="Neuer Ordner" dismissOnEscape={!saving} dismissOnBackdrop={!saving}>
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
		{#if !tagOnly}
			<fieldset class="flex flex-col gap-2">
				<legend class="mb-2 text-sm font-medium text-neutral-700 dark:text-neutral-300"
					>Was ist in dem Ordner?</legend
				>
				{#each KINDS as { value, label, hint } (value)}
					<label
						class="flex cursor-pointer items-start gap-3 rounded-lg border border-neutral-200 px-3.5 py-3 has-checked:border-red-500 has-checked:bg-red-50 dark:border-neutral-700 dark:has-checked:border-red-500 dark:has-checked:bg-red-950/30"
					>
						<input
							type="radio"
							name="{uid}-kind"
							{value}
							bind:group={kind}
							aria-describedby="{uid}-about-{value}"
							aria-label={label}
							class="mt-0.5 size-4 shrink-0 accent-red-600"
						/>
						<span class="text-sm">
							<span class="block font-medium text-neutral-900 dark:text-neutral-100">{label}</span>
							<span id="{uid}-about-{value}" class="text-neutral-500 dark:text-neutral-400"
								>{hint}</span
							>
						</span>
					</label>
				{/each}
			</fieldset>
		{/if}
		{#if kind === 'text'}
			<Input
				id="{uid}-text"
				label="Text"
				hint="Zum Beispiel ein Absender. Gesucht wird überall im Dokument."
				bind:value={text}
				error={textError}
				maxlength={200}
				autocomplete="off"
			/>
		{:else if existingTag}
			<p class="text-sm text-neutral-600 dark:text-neutral-300">
				Den Tag „{existingTag.name}“ gibt es schon. Seine Dokumente ({existingTag.documentCount})
				liegen gleich im Ordner.
			</p>
		{:else}
			<fieldset>
				<legend class="mb-2 text-sm font-medium text-neutral-700 dark:text-neutral-300"
					>Farbe</legend
				>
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
		{/if}
		{#if error}
			<p role="alert" class="text-sm text-red-600 dark:text-red-400">{error}</p>
		{/if}
	</form>

	{#snippet footer()}
		<Button onclick={onClose} disabled={saving}>Abbrechen</Button>
		<Button variant="primary" type="submit" form="{uid}-form" loading={saving}>Erstellen</Button>
	{/snippet}
</Modal>
