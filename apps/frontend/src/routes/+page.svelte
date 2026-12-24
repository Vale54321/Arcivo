<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { Files, FolderPlus, Inbox, Plus } from '@lucide/svelte';
	import { Button, Header, Spinner } from '@arcivo/ui-components';
	import { ApiError, type TagColor } from '$lib/api';
	import DocumentUploader from '$lib/components/documents/DocumentUploader.svelte';
	import { documentsHref } from '$lib/components/filters/document-filter';
	import FolderEditorModal from '$lib/components/folders/FolderEditorModal.svelte';
	import FolderTile from '$lib/components/folders/FolderTile.svelte';
	import { FOLDER_COLOR_STYLES } from '$lib/components/folders/folder-colors';
	import Notice from '$lib/components/Notice.svelte';
	import { foldersState } from '$lib/state/folders.svelte';

	const SUGGESTIONS: { name: string; color: TagColor }[] = [
		{ name: 'Wichtig', color: 'red' },
		{ name: 'Wohnung', color: 'blue' },
		{ name: 'Gesundheit', color: 'green' },
		{ name: 'Versicherungen', color: 'violet' },
		{ name: 'Bank', color: 'amber' },
		{ name: 'Steuer', color: 'teal' },
		{ name: 'Auto', color: 'orange' }
	];
	/** Who has more folders than this knows how it works. */
	const FEW_FOLDERS = 4;

	let editorOpen = $state(false);
	let creating = $state<string | null>(null);
	let error = $state('');

	let shelf = $derived(foldersState.children(null));
	let suggestions = $derived(
		shelf.length > FEW_FOLDERS
			? []
			: SUGGESTIONS.filter(({ name }) => !shelf.some((folder) => folder.name === name))
	);

	onMount(() => {
		// The layout loads them the first time. The counts may have changed since then.
		if (foldersState.loaded) void foldersState.load();
	});

	async function createSuggested(suggestion: { name: string; color: TagColor }) {
		if (creating) return;
		creating = suggestion.name;
		error = '';
		try {
			await foldersState.create(suggestion);
		} catch (cause) {
			// Created in another window in the meantime.
			if (cause instanceof ApiError && cause.status === 409) void foldersState.load();
			else error = 'Der Ordner konnte nicht erstellt werden.';
		} finally {
			creating = null;
		}
	}
</script>

{#if editorOpen}
	<FolderEditorModal onClose={() => (editorOpen = false)} />
{/if}

<DocumentUploader />

<div class="mb-5 flex flex-wrap items-start justify-between gap-4">
	<Header level={1} title="Ordner" description="Hier hat alles seinen Platz." class="!mb-0" />
	<div class="flex flex-wrap gap-2">
		<a
			href={resolve('/documents/')}
			class="inline-flex min-h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium text-neutral-700 outline-none hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-red-500 dark:text-neutral-200 dark:hover:bg-neutral-800"
		>
			<Files size={16} aria-hidden="true" />
			Alle Dokumente
		</a>
		{#if shelf.length > 0}
			<Button onclick={() => (editorOpen = true)}>
				{#snippet leading()}<Plus size={16} />{/snippet}
				Neuer Ordner
			</Button>
		{/if}
	</div>
</div>

{#if error}
	<Notice kind="error" class="mb-4">{error}</Notice>
{/if}

{#if foldersState.failed}
	<div class="mb-4 flex flex-col items-center gap-4 py-6 text-sm text-neutral-500">
		<p role="alert">Die Ordner konnten nicht geladen werden.</p>
		<Button onclick={() => void foldersState.load()}>Erneut versuchen</Button>
	</div>
{/if}

{#if foldersState.loaded}
	<!-- The margin leaves space for the focus rings at the edge of the scroll area. -->
	<div class="-m-1 min-h-0 flex-1 overflow-y-auto p-1 pb-6">
		{#if foldersState.unfiledCount > 0}
			{@const count = foldersState.unfiledCount}
			<a
				href={documentsHref({ unfiled: true })}
				class="mb-6 flex items-center gap-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3.5 text-amber-950 outline-none hover:bg-amber-100 focus-visible:ring-2 focus-visible:ring-red-500 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100 dark:hover:bg-amber-950/70"
			>
				<Inbox size={26} class="shrink-0" aria-hidden="true" />
				<span class="min-w-0 flex-1">
					<span class="block text-base font-semibold"
						>{count === 1
							? '1 Dokument ist noch nicht einsortiert'
							: `${count} Dokumente sind noch nicht einsortiert`}</span
					>
					<span class="block text-sm opacity-80">Ansehen und in Ordner legen</span>
				</span>
			</a>
		{/if}

		{#if shelf.length > 0}
			<ul
				class="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
				aria-label="Ordner"
			>
				{#each shelf as folder (folder.id)}
					<li class="grid min-w-0 grid-cols-1"><FolderTile {folder} /></li>
				{/each}
				<li class="grid min-w-0 grid-cols-1">
					<button
						type="button"
						onclick={() => (editorOpen = true)}
						class="flex min-h-36 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-neutral-300 text-sm font-medium text-neutral-600 outline-none hover:border-neutral-400 hover:bg-neutral-50 focus-visible:ring-2 focus-visible:ring-red-500 dark:border-neutral-700 dark:text-neutral-300 dark:hover:border-neutral-600 dark:hover:bg-neutral-900"
					>
						<FolderPlus size={24} aria-hidden="true" />
						Ordner anlegen
					</button>
				</li>
			</ul>
		{:else}
			<div class="py-6 text-center">
				<h2 class="text-lg font-semibold text-neutral-900 dark:text-neutral-100">
					Lege deinen ersten Ordner an
				</h2>
				<p class="mx-auto mt-1 mb-5 max-w-md text-sm text-neutral-600 dark:text-neutral-400">
					Ordner sind wie die Ordner im Regal: Jedes Dokument liegt in einem davon.
				</p>
				<Button variant="primary" onclick={() => (editorOpen = true)}>
					{#snippet leading()}<Plus size={16} />{/snippet}
					Neuer Ordner
				</Button>
			</div>
		{/if}

		{#if suggestions.length > 0}
			<section aria-labelledby="folder-suggestions" class="mt-8">
				<h2
					id="folder-suggestions"
					class="mb-3 text-sm font-medium text-neutral-600 dark:text-neutral-400 {shelf.length === 0
						? 'text-center'
						: ''}"
				>
					Oder tippe an, was du brauchst:
				</h2>
				<ul class="flex flex-wrap gap-2 {shelf.length === 0 ? 'justify-center' : ''}">
					{#each suggestions as suggestion (suggestion.name)}
						<li>
							<button
								type="button"
								disabled={creating !== null}
								onclick={() => void createSuggested(suggestion)}
								aria-label={`Ordner „${suggestion.name}“ anlegen`}
								class="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-neutral-300 bg-white px-4 text-sm font-medium text-neutral-800 outline-none hover:bg-neutral-50 focus-visible:ring-2 focus-visible:ring-red-500 disabled:opacity-60 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
							>
								{#if creating === suggestion.name}
									<Spinner size={16} />
								{:else}
									<Plus
										size={16}
										class={FOLDER_COLOR_STYLES[suggestion.color].icon}
										aria-hidden="true"
									/>
								{/if}
								{suggestion.name}
							</button>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	</div>
{:else if !foldersState.failed}
	<div class="flex flex-1 items-center justify-center text-neutral-500 dark:text-neutral-400">
		<Spinner size={20} />
	</div>
{/if}
