<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { ArrowRight, FolderOpen, Inbox, Plus } from '@lucide/svelte';
	import { Button, Header, Spinner } from '@arcivo/ui-components';
	import { api, type Tag } from '$lib/api';
	import { getAccessToken } from '$lib/auth';
	import SavedSearchesModal from '$lib/components/filters/SavedSearchesModal.svelte';
	import { documentsHref } from '$lib/components/filters/document-filter';
	import { onlyTag } from '$lib/components/folders/folder';
	import FolderCard from '$lib/components/folders/FolderCard.svelte';
	import FolderEditorModal from '$lib/components/folders/FolderEditorModal.svelte';
	import { TAG_COLOR_STYLES } from '$lib/components/tags/tag-colors';
	import { folders } from '$lib/state/folders.svelte';
	import { savedSearches } from '$lib/state/saved-searches.svelte';
	import { tagsState } from '$lib/state/tags.svelte';

	const MAX_SUGGESTIONS = 12;

	let loading = $state(true);
	let loadFailed = $state(false);
	let untagged = $state(0);
	let creating = $state(false);
	let managing = $state(false);
	let busyTag = $state<string | null>(null);
	let actionError = $state('');

	// The pinned ones come first, as in the navigation.
	let shelf = $derived(
		savedSearches.all.toSorted((left, right) => Number(right.pinned) - Number(left.pinned))
	);
	let suggestions = $derived.by(() => {
		const used = new Set(savedSearches.all.map(onlyTag));
		const names = new Set(savedSearches.all.map(({ name }) => name.toLowerCase()));
		return tagsState.all
			.filter(({ id, name }) => !used.has(id) && !names.has(name.toLowerCase()))
			.toSorted((left, right) => right.documentCount - left.documentCount)
			.slice(0, MAX_SUGGESTIONS);
	});

	onMount(() => {
		// Without a token the layout redirects to the login page.
		if (getAccessToken()) void load();
	});

	$effect(() => {
		void savedSearches.all;
		if (!savedSearches.loaded) return;
		untrack(() => folders.loadContents()).catch((error) =>
			console.error('Inhalt der Ordner nicht geladen:', error)
		);
	});

	async function load() {
		loading = true;
		loadFailed = false;
		try {
			const [page] = await Promise.all([
				api.getDocumentPage({ untagged: true }, { limit: 1 }),
				savedSearches.load(),
				tagsState.load()
			]);
			untagged = page.total ?? 0;
		} catch {
			loadFailed = true;
		} finally {
			loading = false;
		}
	}

	async function createFromTag({ id, name }: Tag) {
		if (busyTag) return;
		busyTag = id;
		actionError = '';
		try {
			await savedSearches.create({ name, filter: { tags: [id] }, pinned: true });
		} catch {
			actionError = `Der Ordner „${name}“ konnte nicht erstellt werden.`;
		} finally {
			busyTag = null;
		}
	}
</script>

<svelte:head>
	<title>Ordner · Arcivo</title>
</svelte:head>

{#if creating}
	<FolderEditorModal onClose={() => (creating = false)} />
{/if}

{#if managing}
	<SavedSearchesModal filter={{}} onClose={() => (managing = false)} />
{/if}

<div class="mb-6 flex flex-wrap items-start justify-between gap-4">
	<Header
		level={1}
		title="Ordner"
		description="Ordner füllen sich selbst. Ein Dokument kann in mehreren liegen."
		class="!mb-0"
	/>
	<div class="flex gap-2">
		{#if savedSearches.all.length > 0}
			<Button onclick={() => (managing = true)}>Verwalten</Button>
		{/if}
		<Button variant="primary" onclick={() => (creating = true)}>
			{#snippet leading()}<Plus size={16} />{/snippet}
			Neuer Ordner
		</Button>
	</div>
</div>

{#if actionError}
	<p
		role="alert"
		class="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
	>
		{actionError}
	</p>
{/if}

{#if loadFailed}
	<div class="flex flex-col items-center gap-4 py-16 text-sm text-neutral-500">
		<p role="alert">Die Ordner konnten nicht geladen werden.</p>
		<Button onclick={() => void load()}>Erneut versuchen</Button>
	</div>
{:else if loading}
	<div class="flex flex-1 items-center justify-center text-neutral-500 dark:text-neutral-400">
		<Spinner size={20} />
	</div>
{:else}
	<div class="-m-1 flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto p-1">
		{#if untagged > 0}
			<a
				href={documentsHref({ untagged: true })}
				class="flex shrink-0 items-center gap-3 rounded-xl border border-dashed border-neutral-300 px-4 py-3 text-sm text-neutral-700 outline-none hover:bg-neutral-50 focus-visible:ring-2 focus-visible:ring-red-500 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800/60"
			>
				<Inbox size={18} class="shrink-0 text-neutral-400" aria-hidden="true" />
				<span class="flex-1">
					{untagged === 1 ? '1 Dokument hat' : `${untagged} Dokumente haben`} noch keinen Tag
				</span>
				<ArrowRight size={16} class="shrink-0" aria-hidden="true" />
			</a>
		{/if}

		{#if shelf.length === 0}
			<div class="flex flex-col items-center gap-3 py-10 text-center text-sm text-neutral-500">
				<FolderOpen size={32} class="text-neutral-400" aria-hidden="true" />
				<p class="max-w-sm">
					Du hast noch keine Ordner. Erstelle einen{suggestions.length > 0
						? ' oder nimm einen deiner Tags'
						: ''}.
				</p>
			</div>
		{:else}
			<ul class="grid shrink-0 grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
				{#each shelf as folder (folder.id)}
					<li class="min-w-0"><FolderCard {folder} content={folders.contents.get(folder.id)} /></li>
				{/each}
			</ul>
		{/if}

		{#if suggestions.length > 0}
			<section aria-labelledby="folders-from-tags" class="shrink-0 pb-2">
				<h2
					id="folders-from-tags"
					class="mb-3 text-sm font-medium text-neutral-500 dark:text-neutral-400"
				>
					Ordner aus deinen Tags
				</h2>
				<div class="flex flex-wrap gap-2">
					{#each suggestions as tag (tag.id)}
						<button
							type="button"
							disabled={busyTag !== null}
							onclick={() => void createFromTag(tag)}
							aria-label={`Ordner für „${tag.name}“ erstellen`}
							class="inline-flex min-h-9 max-w-full cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-sm font-medium outline-none hover:opacity-75 focus-visible:ring-2 focus-visible:ring-red-500 disabled:cursor-wait {TAG_COLOR_STYLES[
								tag.color
							].chip}"
						>
							<Plus size={14} class="shrink-0" aria-hidden="true" />
							<span class="truncate">{tag.name}</span>
							<span class="text-xs tabular-nums opacity-70">{tag.documentCount}</span>
						</button>
					{/each}
				</div>
			</section>
		{/if}
	</div>
{/if}
