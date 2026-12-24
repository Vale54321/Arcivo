<script lang="ts">
	import { Folder as FolderIcon, FolderInput } from '@lucide/svelte';
	import type { Document } from '$lib/api';
	import { displayTitle } from '$lib/components/documents/document-formatters';
	import { documentsHref } from '$lib/components/filters/document-filter';
	import { foldersState } from '$lib/state/folders.svelte';
	import { FOLDER_COLOR_STYLES } from './folder-colors';

	/** Where a document is, or a button to put it into a folder. */
	let { doc, onMove }: { doc: Document; onMove: (doc: Document) => void } = $props();

	let folder = $derived(foldersState.find(doc.folderId));
	const layout =
		'inline-flex min-h-6 max-w-full items-center gap-1.5 rounded text-xs outline-none focus-visible:ring-2 focus-visible:ring-red-500';
</script>

<!-- A click in a list row would also open the document. -->
{#if folder}
	<a
		href={documentsHref({ folder: folder.id })}
		onclick={(event) => event.stopPropagation()}
		title={`Ordner „${foldersState.label(folder.id)}“ öffnen`}
		class="{layout} text-neutral-600 hover:underline dark:text-neutral-300"
	>
		<FolderIcon
			size={14}
			fill="currentColor"
			fill-opacity={0.25}
			class="shrink-0 {FOLDER_COLOR_STYLES[folder.color].icon}"
			aria-hidden="true"
		/>
		<span class="truncate">{foldersState.label(folder.id)}</span>
	</a>
{:else if doc.folderId === null}
	<button
		type="button"
		onclick={(event) => {
			event.stopPropagation();
			onMove(doc);
		}}
		aria-label={`„${displayTitle(doc)}“ in einen Ordner legen`}
		class="{layout} cursor-pointer font-medium text-red-700 hover:underline dark:text-red-400"
	>
		<FolderInput size={14} class="shrink-0" aria-hidden="true" />
		In Ordner legen
	</button>
{/if}
