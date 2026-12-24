<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { ChevronRight, FolderPlus, Pencil, Trash2 } from '@lucide/svelte';
	import { MAX_FOLDER_DEPTH } from '@arcivo/api-contracts';
	import { Button } from '@arcivo/ui-components';
	import { api, type Folder } from '$lib/api';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import Notice from '$lib/components/Notice.svelte';
	import { documentsHref } from '$lib/components/filters/document-filter';
	import { foldersState } from '$lib/state/folders.svelte';
	import FolderEditorModal from './FolderEditorModal.svelte';

	// Without icons, the words fit next to each other on phones.
	const WORDS_ON_PHONES = 'max-sm:!px-3 max-sm:[&>[aria-hidden]]:hidden';

	/** The way back to the shelf, and what can be done with the open folder. */
	let { folder }: { folder?: Folder } = $props();

	let path = $derived(foldersState.path(folder?.id));
	let editor = $state.raw<{ folder?: Folder; parent?: Folder } | null>(null);
	let confirmOpen = $state(false);
	let deleting = $state(false);
	let error = $state('');

	let deleteMessage = $derived.by(() => {
		if (!folder) return '';
		const { id } = folder;
		const below = foldersState.all.filter(
			(entry) => entry.id !== id && foldersState.path(entry.id).some((parent) => parent.id === id)
		).length;
		const count = foldersState.documentsWithin(id);
		const what =
			below === 0
				? `„${folder.name}“ wird gelöscht.`
				: `„${folder.name}“ und ${below === 1 ? 'der Ordner' : `die ${below} Ordner`} darin werden gelöscht.`;
		if (count === 0) return what;
		return `${what} ${count === 1 ? 'Das Dokument bleibt' : `Die ${count} Dokumente bleiben`} erhalten und ${count === 1 ? 'liegt' : 'liegen'} danach unter „Nicht einsortiert“.`;
	});

	async function confirmDelete() {
		if (!folder) return;
		const { id, parentId } = folder;
		deleting = true;
		error = '';
		try {
			await api.deleteFolder(id);
			// First leaves the folder, which would otherwise be reported as missing.
			await goto(parentId ? documentsHref({ folder: parentId }) : resolve('/'), {
				replaceState: true
			});
			await foldersState.load();
		} catch (cause) {
			error = 'Der Ordner konnte nicht gelöscht werden.';
			console.error('Ordner nicht gelöscht:', cause);
		} finally {
			deleting = false;
			confirmOpen = false;
		}
	}
</script>

{#if editor}
	<FolderEditorModal {...editor} onClose={() => (editor = null)} />
{/if}

<ConfirmDialog
	open={confirmOpen}
	title="Ordner löschen"
	message={deleteMessage}
	loading={deleting}
	onConfirm={confirmDelete}
	onCancel={() => (confirmOpen = false)}
/>

<div class="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
	<nav aria-label="Pfad" class="min-w-0">
		<ol class="flex flex-wrap items-center gap-1 text-sm text-neutral-500 dark:text-neutral-400">
			<li>
				<a
					href={resolve('/')}
					class="rounded py-1 underline underline-offset-2 hover:text-neutral-900 dark:hover:text-neutral-100"
					>Alle Ordner</a
				>
			</li>
			{#each path as entry, index (entry.id)}
				<li class="flex min-w-0 items-center gap-1">
					<ChevronRight size={14} class="shrink-0" aria-hidden="true" />
					{#if index < path.length - 1}
						<a
							href={documentsHref({ folder: entry.id })}
							class="truncate rounded py-1 underline underline-offset-2 hover:text-neutral-900 dark:hover:text-neutral-100"
							>{entry.name}</a
						>
					{:else}
						<span class="truncate" aria-current="page">{entry.name}</span>
					{/if}
				</li>
			{/each}
		</ol>
	</nav>
	{#if folder}
		<div class="flex flex-wrap gap-2 max-sm:gap-1.5">
			{#if path.length < MAX_FOLDER_DEPTH}
				<Button class={WORDS_ON_PHONES} onclick={() => (editor = { parent: folder })}>
					{#snippet leading()}<FolderPlus size={15} />{/snippet}
					Unterordner
				</Button>
			{/if}
			<Button class={WORDS_ON_PHONES} onclick={() => (editor = { folder })}>
				{#snippet leading()}<Pencil size={15} />{/snippet}
				Bearbeiten
			</Button>
			<Button
				variant="danger-hint"
				class={WORDS_ON_PHONES}
				aria-label="Ordner löschen"
				onclick={() => (confirmOpen = true)}
			>
				{#snippet leading()}<Trash2 size={15} />{/snippet}
				Löschen
			</Button>
		</div>
	{/if}
</div>
{#if error}
	<Notice kind="error" class="mb-3">{error}</Notice>
{/if}
