<script lang="ts">
	import { onDestroy } from 'svelte';
	import { CircleAlert, FolderCheck, X } from '@lucide/svelte';
	import { Button } from '@arcivo/ui-components';
	import { api, type Document, type DocumentFilter } from '$lib/api';
	import { displayTitle } from '$lib/components/documents/document-formatters';
	import { documentList } from '$lib/state/document-list.svelte';
	import { foldersState } from '$lib/state/folders.svelte';
	import { updateRecentDocument } from '$lib/state/recent-documents';
	import FolderPickerModal from './FolderPickerModal.svelte';

	// Long enough to read it and to notice a mistake.
	const NOTICE_MS = 12_000;

	/** Asks for a folder, moves the document and offers to undo that. */
	let { filter }: { filter: DocumentFilter } = $props();

	let doc = $state.raw<Document | null>(null);
	let notice = $state.raw<{ text: string; failed?: boolean; undo?: () => Promise<void> } | null>(
		null
	);
	let undoing = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;
	onDestroy(() => clearTimeout(timer));

	export function open(target: Document) {
		doc = target;
	}

	function show(next: typeof notice) {
		clearTimeout(timer);
		notice = next;
		if (next && !next.failed) timer = setTimeout(() => (notice = null), NOTICE_MS);
	}

	function belongsHere({ folderId }: Document): boolean {
		if (filter.unfiled) return folderId === null;
		if (!filter.folder) return true;
		if (!filter.subfolders) return folderId === filter.folder;
		return foldersState.path(folderId).some(({ id }) => id === filter.folder);
	}

	async function move(target: Document, folderId: string | null) {
		const saved = await api.updateDocument(target.id, { folderId });
		if (belongsHere(saved)) documentList.update(saved);
		else documentList.remove(saved.id);
		updateRecentDocument(saved);
		void foldersState.load();
		show({
			text: folderId
				? `„${displayTitle(saved)}“ liegt jetzt in „${foldersState.label(folderId)}“.`
				: `„${displayTitle(saved)}“ liegt in keinem Ordner mehr.`,
			undo: async () => {
				updateRecentDocument(await api.updateDocument(target.id, { folderId: target.folderId }));
				void foldersState.load();
				// It goes back to its old position in the list.
				await documentList.reload();
			}
		});
	}

	async function undo() {
		if (!notice?.undo || undoing) return;
		undoing = true;
		try {
			await notice.undo();
			show({ text: 'Das Dokument liegt wieder dort, wo es war.' });
		} catch (error) {
			show({ text: 'Das konnte nicht rückgängig gemacht werden.', failed: true });
			console.error('Verschieben nicht rückgängig gemacht:', error);
		} finally {
			undoing = false;
		}
	}
</script>

{#if doc}
	{@const target = doc}
	<FolderPickerModal
		doc={target}
		onPick={(folderId) => move(target, folderId)}
		onClose={() => (doc = null)}
	/>
{/if}

<div
	role="status"
	class="pointer-events-none fixed inset-x-4 bottom-5 z-40 flex justify-center lg:left-56"
>
	{#if notice}
		<div
			class="pointer-events-auto flex max-w-xl items-center gap-3 rounded-xl border border-neutral-200 bg-white py-2.5 pr-2 pl-4 text-sm text-neutral-800 shadow-lg dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
		>
			{#if notice.failed}
				<CircleAlert size={18} class="shrink-0 text-red-600 dark:text-red-400" />
			{:else}
				<FolderCheck size={18} class="shrink-0 text-green-600 dark:text-green-400" />
			{/if}
			<span class="min-w-0 flex-1 break-words">{notice.text}</span>
			{#if notice.undo}
				<Button onclick={() => void undo()} loading={undoing}>Rückgängig</Button>
			{/if}
			<Button variant="ghost" iconOnly onclick={() => show(null)} aria-label="Meldung schließen">
				<X size={16} />
			</Button>
		</div>
	{/if}
</div>
