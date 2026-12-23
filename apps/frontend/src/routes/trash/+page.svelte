<script lang="ts">
	import { onMount } from 'svelte';
	import { RotateCcw, Trash2 } from '@lucide/svelte';
	import { Button, Header, Spinner } from '@arcivo/ui-components';
	import { api, type TrashedDocument } from '$lib/api';
	import { getAccessToken } from '$lib/auth';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import DocumentThumbnail from '$lib/components/documents/DocumentThumbnail.svelte';
	import {
		displayTitle,
		formatSize,
		mimeIcon
	} from '$lib/components/documents/document-formatters';

	let docs = $state<TrashedDocument[]>([]);
	let loading = $state(true);
	let loadFailed = $state(false);
	let actionError = $state('');
	let restoringIds = $state<string[]>([]);
	let confirmDoc = $state<TrashedDocument | null>(null);
	let deleteLoading = $state(false);
	let emptyDialogOpen = $state(false);
	let emptyDialogLoading = $state(false);
	let emptyLoading = $state(false);

	onMount(() => {
		// Without a token the layout redirects to the login page.
		if (getAccessToken()) void loadTrash();
	});

	async function loadTrash() {
		loading = true;
		loadFailed = false;
		try {
			docs = await api.getTrashedDocuments();
		} catch {
			loadFailed = true;
		} finally {
			loading = false;
		}
	}

	async function restore(doc: TrashedDocument) {
		actionError = '';
		restoringIds = [...restoringIds, doc.id];
		try {
			await api.restoreDocument(doc.id);
			docs = docs.filter(({ id }) => id !== doc.id);
		} catch {
			actionError = `„${displayTitle(doc)}“ konnte nicht wiederhergestellt werden.`;
		} finally {
			restoringIds = restoringIds.filter((id) => id !== doc.id);
		}
	}

	async function confirmDelete() {
		const doc = confirmDoc;
		if (!doc) return;
		actionError = '';
		deleteLoading = true;
		try {
			await api.deleteDocumentPermanently(doc.id);
			docs = docs.filter(({ id }) => id !== doc.id);
		} catch {
			actionError = `„${displayTitle(doc)}“ konnte nicht gelöscht werden.`;
		} finally {
			deleteLoading = false;
			confirmDoc = null;
		}
	}

	async function openEmptyDialog() {
		actionError = '';
		emptyDialogLoading = true;
		try {
			// The list may be outdated, and the dialog has to state the right number.
			docs = await api.getTrashedDocuments();
			emptyDialogOpen = docs.length > 0;
		} catch {
			actionError = 'Der Papierkorb konnte nicht geladen werden.';
		} finally {
			emptyDialogLoading = false;
		}
	}

	async function confirmEmpty() {
		actionError = '';
		emptyLoading = true;
		try {
			await api.emptyTrash();
		} catch {
			actionError = 'Der Papierkorb konnte nicht vollständig geleert werden.';
		} finally {
			emptyLoading = false;
			emptyDialogOpen = false;
		}
		// Shows what is still in the trash, also after an error.
		await loadTrash();
	}

	function formatDate(value: string): string {
		return new Date(value).toLocaleDateString('de-DE');
	}
</script>

<svelte:head>
	<title>Papierkorb · Arcivo</title>
</svelte:head>

<ConfirmDialog
	open={confirmDoc !== null}
	title="Endgültig löschen"
	message={confirmDoc ? `„${displayTitle(confirmDoc)}“ wird unwiderruflich gelöscht.` : ''}
	confirmLabel="Endgültig löschen"
	loading={deleteLoading}
	onConfirm={confirmDelete}
	onCancel={() => (confirmDoc = null)}
/>

<ConfirmDialog
	open={emptyDialogOpen}
	title="Papierkorb leeren"
	message={`${docs.length === 1 ? '1 Dokument wird' : `${docs.length} Dokumente werden`} unwiderruflich gelöscht.`}
	confirmLabel="Papierkorb leeren"
	loading={emptyLoading}
	onConfirm={confirmEmpty}
	onCancel={() => (emptyDialogOpen = false)}
/>

<div class="mb-7 flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
	<Header
		level={1}
		title="Papierkorb"
		description="Gelöschte Dokumente kannst du hier wiederherstellen oder endgültig löschen."
		class="!mb-0"
	/>
	{#if !loading && !loadFailed && docs.length > 0}
		<Button
			variant="outline"
			loading={emptyDialogLoading}
			disabled={restoringIds.length > 0}
			onclick={() => void openEmptyDialog()}
		>
			{#snippet leading()}
				<Trash2 size={15} />
			{/snippet}
			Papierkorb leeren
		</Button>
	{/if}
</div>

{#if actionError}
	<p
		role="alert"
		class="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
	>
		{actionError}
	</p>
{/if}

{#if loading}
	<div class="flex flex-1 items-center justify-center text-neutral-500 dark:text-neutral-400">
		<Spinner size={20} />
	</div>
{:else if loadFailed}
	<div class="flex flex-col items-center gap-4 py-16 text-sm text-neutral-500">
		<p role="alert">Der Papierkorb konnte nicht geladen werden.</p>
		<Button onclick={() => void loadTrash()}>Erneut versuchen</Button>
	</div>
{:else if docs.length === 0}
	<div class="flex flex-col items-center gap-3 py-16 text-sm text-neutral-400">
		<Trash2 size={28} />
		<p>Der Papierkorb ist leer.</p>
	</div>
{:else}
	<ul
		class="min-h-0 divide-y divide-neutral-100 overflow-y-auto rounded-xl border border-neutral-200 bg-white dark:divide-neutral-800/60 dark:border-neutral-800 dark:bg-neutral-900"
	>
		{#each docs as doc (doc.id)}
			{@const Icon = mimeIcon(doc.mimeType)}
			{@const restoring = restoringIds.includes(doc.id)}
			<li class="flex items-center gap-3 px-4 py-3">
				<span
					class="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md bg-neutral-100 text-neutral-400 dark:bg-neutral-800 dark:text-neutral-500"
				>
					{#if doc.hasThumbnail}
						<DocumentThumbnail documentId={doc.id} class="h-full w-full object-cover" />
					{:else}
						<Icon size={16} />
					{/if}
				</span>
				<div class="min-w-0 flex-1">
					<p
						class="truncate text-sm font-medium text-neutral-800 dark:text-neutral-200"
						title={displayTitle(doc)}
					>
						{displayTitle(doc)}
					</p>
					<p class="text-xs text-neutral-500 dark:text-neutral-400">
						{formatSize(doc.size)} · Gelöscht am {formatDate(doc.deletedAt)}
						{#if doc.purgeAt}
							· Wird am {formatDate(doc.purgeAt)} endgültig gelöscht
						{/if}
					</p>
				</div>
				<Button
					variant="ghost"
					loading={restoring}
					onclick={() => void restore(doc)}
					aria-label={`„${displayTitle(doc)}“ wiederherstellen`}
					title="Wiederherstellen"
					class="px-2 sm:px-4"
				>
					{#snippet leading()}
						<RotateCcw size={15} />
					{/snippet}
					<span class="hidden sm:inline">Wiederherstellen</span>
				</Button>
				<Button
					variant="danger-hint"
					iconOnly
					disabled={restoring}
					onclick={() => (confirmDoc = doc)}
					aria-label={`„${displayTitle(doc)}“ endgültig löschen`}
					title="Endgültig löschen"
				>
					<Trash2 size={15} />
				</Button>
			</li>
		{/each}
	</ul>
{/if}
