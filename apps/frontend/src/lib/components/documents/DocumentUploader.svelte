<script lang="ts">
	import { foldersState } from '$lib/state/folders.svelte';
	import { uploads } from '$lib/state/uploads.svelte';
	import { uploadOpen } from '$lib/stores';
	import DragDropOverlay from './DragDropOverlay.svelte';
	import UploadToastPanel from './UploadToastPanel.svelte';

	/** Takes files from the upload button and from everywhere on the page. */
	let { folderId }: { folderId?: string } = $props();

	let fileInput = $state<HTMLInputElement | null>(null);
	let dragOver = $state(false);

	$effect(() => {
		if ($uploadOpen) {
			fileInput?.click();
			uploadOpen.set(false);
		}
	});

	function upload(files: FileList) {
		void uploads.upload(files, { folderId });
	}

	function onFileChange() {
		if (!fileInput?.files?.length) return;
		upload(fileInput.files);
		// Otherwise choosing the same file again, for example after an error, does
		// nothing. The files are already copied at this point.
		fileInput.value = '';
	}

	function onPageDragEnter(e: DragEvent) {
		if (e.dataTransfer?.types.includes('Files')) dragOver = true;
	}

	function onPageDragLeave(e: DragEvent) {
		if ((e.target as HTMLElement)?.nodeName === 'HTML' || (e.clientX === 0 && e.clientY === 0)) {
			dragOver = false;
		}
	}

	function onPageDrop(e: DragEvent) {
		e.preventDefault();
		dragOver = false;
		const files = e.dataTransfer?.files;
		if (files?.length) upload(files);
	}
</script>

<svelte:window
	ondragenter={onPageDragEnter}
	ondragleave={onPageDragLeave}
	ondragover={(e) => e.preventDefault()}
	ondrop={onPageDrop}
/>

<input type="file" multiple bind:this={fileInput} onchange={onFileChange} class="sr-only" />

<DragDropOverlay
	visible={dragOver}
	folderName={folderId && foldersState.label(folderId)}
	onFilesDropped={upload}
	onClose={() => (dragOver = false)}
/>

<UploadToastPanel
	pendingFile={uploads.pendingFile}
	checksumming={uploads.checksumming}
	uploadProgress={uploads.progress}
	uploadResults={uploads.messages}
	onDismiss={(id) => uploads.dismiss(id)}
/>
