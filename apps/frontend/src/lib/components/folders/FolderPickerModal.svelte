<script lang="ts">
	import { onMount } from 'svelte';
	import { Check, Plus } from '@lucide/svelte';
	import { acceptsDocuments } from '@arcivo/api-contracts';
	import { Button, Modal, Spinner } from '@arcivo/ui-components';
	import type { Document } from '$lib/api';
	import { displayTitle } from '$lib/components/documents/document-formatters';
	import { addFailure, folders } from '$lib/state/folders.svelte';
	import { savedSearches } from '$lib/state/saved-searches.svelte';
	import { onlyTag, type Folder } from './folder';
	import FolderEditorModal from './FolderEditorModal.svelte';
	import FolderIcon from './FolderIcon.svelte';

	/** Mount it to open the dialog. */
	let { doc, onClose }: { doc: Document; onClose: () => void } = $props();

	// The dialog follows its own changes to the document.
	// svelte-ignore state_referenced_locally
	let tagIds = $state.raw(doc.tags.map(({ id }) => id));
	/** Folders with more conditions than a tag, where only the server knows the answer. */
	let addedTo = $state.raw<string[]>([]);
	let creating = $state(false);
	let busyId = $state<string | null>(null);
	let error = $state('');
	let loadFailed = $state(false);
	let choices = $derived(savedSearches.all.filter(({ filter }) => acceptsDocuments(filter)));

	onMount(() => void load());

	async function load() {
		loadFailed = false;
		try {
			await savedSearches.load();
		} catch {
			loadFailed = true;
		}
	}

	function contains(folder: Folder): boolean {
		const tag = onlyTag(folder);
		return tag ? tagIds.includes(tag) : addedTo.includes(folder.id);
	}

	async function toggle(folder: Folder) {
		if (busyId) return;
		busyId = folder.id;
		error = '';
		const tag = onlyTag(folder);
		const removing = tag !== undefined && tagIds.includes(tag);
		try {
			if (removing) {
				await folders.removeTags(doc.id, [tag]);
				tagIds = tagIds.filter((id) => id !== tag);
			} else {
				tagIds = [...tagIds, ...(await folders.add(folder, doc.id))];
				addedTo = [...addedTo, folder.id];
			}
		} catch (cause) {
			error = removing
				? `Das Dokument konnte nicht aus „${folder.name}“ genommen werden.`
				: addFailure(cause, displayTitle(doc), folder);
		} finally {
			busyId = null;
		}
	}
</script>

{#if creating}
	<FolderEditorModal
		tagOnly
		onClose={() => (creating = false)}
		onCreated={(folder) => {
			// A new folder of an existing tag may already contain the document.
			if (!contains(folder)) void toggle(folder);
		}}
	/>
{:else}
	<Modal open {onClose} title="In Ordner legen">
		<p class="text-sm break-words text-neutral-500 dark:text-neutral-400">
			„{displayTitle(doc)}“ kann in mehreren Ordnern liegen.
		</p>
		{#if error}
			<p role="alert" class="text-sm text-red-600 dark:text-red-400">{error}</p>
		{/if}
		{#if loadFailed && !savedSearches.loaded}
			<div class="flex flex-col items-center gap-3 py-6 text-sm text-neutral-500">
				<p role="alert">Die Ordner konnten nicht geladen werden.</p>
				<Button onclick={() => void load()}>Erneut versuchen</Button>
			</div>
		{:else if !savedSearches.loaded}
			<div class="flex justify-center py-6 text-neutral-400"><Spinner size={20} /></div>
		{:else}
			{#if choices.length === 0}
				<p class="py-4 text-center text-sm text-neutral-500 dark:text-neutral-400">
					Es gibt noch keinen Ordner, in den du etwas legen kannst.
				</p>
			{/if}
			<ul class="-mx-2 flex flex-col gap-1">
				{#each choices as folder (folder.id)}
					{@const inside = contains(folder)}
					<li>
						<button
							type="button"
							aria-pressed={inside}
							onclick={() => void toggle(folder)}
							class="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg px-3 text-left text-sm text-neutral-800 outline-none hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-red-500 dark:text-neutral-100 dark:hover:bg-neutral-800"
						>
							<FolderIcon {folder} />
							<span class="min-w-0 flex-1 truncate">{folder.name}</span>
							{#if busyId === folder.id}
								<Spinner size={16} />
							{:else if inside}
								<Check size={18} class="text-green-600 dark:text-green-400" aria-hidden="true" />
							{/if}
						</button>
					</li>
				{/each}
			</ul>
		{/if}

		{#snippet footer()}
			<Button onclick={() => (creating = true)} disabled={busyId !== null} class="mr-auto">
				{#snippet leading()}<Plus size={16} />{/snippet}
				Neuer Ordner
			</Button>
			<Button variant="primary" onclick={onClose}>Fertig</Button>
		{/snippet}
	</Modal>
{/if}
