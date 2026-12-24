<script lang="ts">
	import { Check, Folder as FolderIcon, FolderMinus, Plus } from '@lucide/svelte';
	import { Button, Input, Modal } from '@arcivo/ui-components';
	import { ApiError, type Document } from '$lib/api';
	import { displayTitle } from '$lib/components/documents/document-formatters';
	import { suggestTagColor } from '$lib/components/tags/tag-colors';
	import { foldersState } from '$lib/state/folders.svelte';
	import { FOLDER_COLOR_STYLES } from './folder-colors';

	/** With more folders than this, typing is faster than looking. */
	const MANY_FOLDERS = 8;

	let {
		doc,
		onPick,
		onClose
	}: {
		doc: Document;
		/** Null takes the document out of its folder. */
		onPick: (folderId: string | null) => Promise<void>;
		onClose: () => void;
	} = $props();

	let query = $state('');
	let creating = $state(false);
	let newName = $state('');
	let nameError = $state('');
	let error = $state('');
	let busy = $state(false);

	let nodes = $derived.by(() => {
		const term = query.trim().toLocaleLowerCase('de');
		if (!term) return foldersState.tree;
		return foldersState.tree.filter(({ folder }) =>
			foldersState.label(folder.id).toLocaleLowerCase('de').includes(term)
		);
	});

	async function pick(folderId: string | null) {
		if (busy) return;
		if (folderId === doc.folderId) return onClose();
		busy = true;
		error = '';
		try {
			await onPick(folderId);
			onClose();
		} catch (cause) {
			error = 'Das Dokument konnte nicht verschoben werden.';
			console.error('Dokument nicht verschoben:', cause);
		} finally {
			busy = false;
		}
	}

	async function createAndPick(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		const name = newName.trim();
		nameError = name ? '' : 'Gib einen Namen ein.';
		if (nameError) return;
		busy = true;
		let folderId: string;
		try {
			const color = suggestTagColor(foldersState.all);
			folderId = (await foldersState.create({ name, color })).id;
			creating = false;
			newName = '';
		} catch (cause) {
			nameError =
				cause instanceof ApiError && cause.status === 409
					? 'Diesen Ordner gibt es schon.'
					: 'Der Ordner konnte nicht erstellt werden.';
			return;
		} finally {
			busy = false;
		}
		await pick(folderId);
	}
</script>

<Modal open {onClose} title="In welchen Ordner?" dismissOnEscape={!busy} dismissOnBackdrop={!busy}>
	<p class="text-sm break-words text-neutral-600 dark:text-neutral-300">
		„{displayTitle(doc)}“
	</p>

	{#if foldersState.all.length > MANY_FOLDERS}
		<Input
			variant="search"
			bind:value={query}
			placeholder="Ordner suchen"
			aria-label="Ordner suchen"
			autocomplete="off"
		/>
	{/if}

	{#if error}
		<p role="alert" class="text-sm text-red-600 dark:text-red-400">{error}</p>
	{/if}

	<ul class="-mx-2 flex flex-col" aria-label="Ordner">
		{#each nodes as { folder, depth } (folder.id)}
			{@const current = folder.id === doc.folderId}
			<li style:padding-left="{query.trim() ? 0 : depth * 1.5}rem">
				<button
					type="button"
					disabled={busy}
					onclick={() => void pick(folder.id)}
					aria-current={current ? 'true' : undefined}
					class="flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-left text-base text-neutral-900 outline-none hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-inset disabled:opacity-60 dark:text-neutral-100 dark:hover:bg-neutral-800"
				>
					<FolderIcon
						size={20}
						fill="currentColor"
						fill-opacity={0.25}
						class="shrink-0 {FOLDER_COLOR_STYLES[folder.color].icon}"
						aria-hidden="true"
					/>
					<span class="min-w-0 flex-1 break-words"
						>{query.trim() ? foldersState.label(folder.id) : folder.name}</span
					>
					{#if current}
						<span
							class="flex shrink-0 items-center gap-1 text-sm text-neutral-500 dark:text-neutral-400"
						>
							<Check size={16} aria-hidden="true" /> Liegt hier
						</span>
					{/if}
				</button>
			</li>
		{:else}
			<li class="px-3 py-2 text-sm text-neutral-500 dark:text-neutral-400">
				{query.trim() ? 'Kein Ordner heißt so.' : 'Du hast noch keine Ordner. Lege den ersten an.'}
			</li>
		{/each}
	</ul>

	{#if creating || foldersState.all.length === 0}
		<form onsubmit={createAndPick} class="flex flex-col gap-2 sm:flex-row sm:items-end" novalidate>
			<!-- svelte-ignore a11y_autofocus -->
			<Input
				label="Name des neuen Ordners"
				bind:value={newName}
				error={nameError}
				maxlength={50}
				autocomplete="off"
				containerClass="flex-1"
				autofocus
			/>
			<Button variant="primary" type="submit" loading={busy}>Anlegen und hineinlegen</Button>
		</form>
	{/if}

	{#snippet footer()}
		<div class="flex flex-1 flex-wrap gap-2">
			{#if !creating && foldersState.all.length > 0}
				<Button onclick={() => (creating = true)} disabled={busy}>
					{#snippet leading()}<Plus size={15} />{/snippet}
					Neuer Ordner
				</Button>
			{/if}
			{#if doc.folderId}
				<Button onclick={() => void pick(null)} disabled={busy}>
					{#snippet leading()}<FolderMinus size={15} />{/snippet}
					Aus dem Ordner nehmen
				</Button>
			{/if}
		</div>
		<Button variant="secondary" onclick={onClose} disabled={busy}>Abbrechen</Button>
	{/snippet}
</Modal>
