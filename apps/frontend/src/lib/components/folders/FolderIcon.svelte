<script lang="ts">
	import { Folder as FolderIcon, FolderSearch } from '@lucide/svelte';
	import { acceptsDocuments } from '@arcivo/api-contracts';
	import { tagsState } from '$lib/state/tags.svelte';
	import { folderColor, type Folder } from './folder';
	import { FOLDER_STYLES } from './folder-colors';

	let { folder, size = 18 }: { folder: Folder; size?: number } = $props();

	let Icon = $derived(acceptsDocuments(folder.filter) ? FolderIcon : FolderSearch);
	let color = $derived(FOLDER_STYLES[folderColor(folder, tagsState.all)].icon);
</script>

<Icon {size} class="shrink-0 {color}" aria-hidden="true" />
