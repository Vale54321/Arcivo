<script lang="ts">
	import { onMount } from 'svelte';
	import { Pencil, Plus, Tag as TagIcon, Trash2 } from '@lucide/svelte';
	import { Button, Header, Spinner } from '@arcivo/ui-components';
	import type { Tag } from '$lib/api';
	import { getAccessToken } from '$lib/auth';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import { documentsHref } from '$lib/components/filters/document-filter';
	import TagChip from '$lib/components/tags/TagChip.svelte';
	import TagEditorModal from '$lib/components/tags/TagEditorModal.svelte';
	import { savedSearches } from '$lib/state/saved-searches.svelte';
	import { tagsState } from '$lib/state/tags.svelte';

	let loading = $state(true);
	let loadFailed = $state(false);
	let editor = $state.raw<{ tag: Tag | null } | null>(null);
	let confirmTag = $state.raw<Tag | null>(null);
	let deleting = $state(false);
	let actionError = $state('');

	onMount(() => {
		// Without a token the layout redirects to the login page.
		if (getAccessToken()) void load();
	});

	async function load() {
		loading = true;
		loadFailed = false;
		try {
			await tagsState.load();
		} catch {
			loadFailed = true;
		} finally {
			loading = false;
		}
	}

	async function confirmDelete() {
		const tag = confirmTag;
		if (!tag) return;
		actionError = '';
		deleting = true;
		try {
			await tagsState.remove(tag.id);
		} catch {
			actionError = `„${tag.name}“ konnte nicht gelöscht werden.`;
		} finally {
			deleting = false;
			confirmTag = null;
		}
	}

	function countLabel(count: number): string {
		return `${count} Dokument${count === 1 ? '' : 'e'}`;
	}

	function deleteMessage({ id, name, documentCount }: Tag): string {
		const affected = savedSearches.all
			.filter(({ filter }) => filter.tags?.includes(id))
			.map((folder) => `„${folder.name}“`);
		const folders =
			affected.length > 0 ? ` Diese Ordner brauchen ihn: ${affected.join(', ')}.` : '';
		if (documentCount === 0) return `„${name}“ wird gelöscht.${folders}`;
		return `„${name}“ wird gelöscht und von ${countLabel(documentCount)} entfernt. Die Dokumente selbst bleiben erhalten.${folders}`;
	}
</script>

<svelte:head>
	<title>Tags · Arcivo</title>
</svelte:head>

{#if editor}
	<TagEditorModal tag={editor.tag} onClose={() => (editor = null)} />
{/if}

<ConfirmDialog
	open={confirmTag !== null}
	title="Tag löschen"
	message={confirmTag ? deleteMessage(confirmTag) : ''}
	loading={deleting}
	onConfirm={confirmDelete}
	onCancel={() => (confirmTag = null)}
/>

<div class="mb-7 flex flex-wrap items-start justify-between gap-4">
	<Header level={1} title="Tags" description="Ordne Dokumente nach deinen Themen." class="!mb-0" />
	<Button variant="primary" onclick={() => (editor = { tag: null })}>
		{#snippet leading()}<Plus size={16} />{/snippet}
		Neuer Tag
	</Button>
</div>

{#if actionError}
	<p
		role="alert"
		class="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
	>
		{actionError}
	</p>
{/if}

{#if loading && !tagsState.loaded}
	<div class="flex flex-1 items-center justify-center text-neutral-500 dark:text-neutral-400">
		<Spinner size={20} />
	</div>
{:else if loadFailed}
	<div class="flex flex-col items-center gap-4 py-16 text-sm text-neutral-500">
		<p role="alert">Die Tags konnten nicht geladen werden.</p>
		<Button onclick={() => void load()}>Erneut versuchen</Button>
	</div>
{:else if tagsState.all.length === 0}
	<div class="flex flex-col items-center gap-3 py-16 text-center text-sm text-neutral-500">
		<TagIcon size={28} class="text-neutral-400" />
		<p>Du hast noch keine Tags. Du kannst sie hier oder direkt an einem Dokument erstellen.</p>
	</div>
{:else}
	<ul
		class="min-h-0 divide-y divide-neutral-100 overflow-y-auto rounded-xl border border-neutral-200 bg-white dark:divide-neutral-800/60 dark:border-neutral-800 dark:bg-neutral-900"
	>
		{#each tagsState.all as tag (tag.id)}
			<li class="flex items-center gap-2 px-4 py-3">
				<div class="min-w-0 flex-1">
					<div class="flex items-center gap-3">
						<TagChip {tag} size="md" />
						{#if tag.documentCount > 0}
							<a
								href={documentsHref({ tags: [tag.id] })}
								aria-label={`${countLabel(tag.documentCount)} mit „${tag.name}“ anzeigen`}
								class="shrink-0 rounded text-xs text-neutral-500 underline underline-offset-2 outline-none hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-red-500 dark:text-neutral-400 dark:hover:text-neutral-100"
							>
								{countLabel(tag.documentCount)}
							</a>
						{:else}
							<span class="shrink-0 text-xs text-neutral-500 dark:text-neutral-400">
								{countLabel(0)}
							</span>
						{/if}
					</div>
					{#if tag.description}
						<p class="mt-1.5 text-sm text-neutral-600 dark:text-neutral-300">{tag.description}</p>
					{/if}
				</div>
				<Button
					variant="ghost"
					iconOnly
					onclick={() => (editor = { tag })}
					aria-label={`„${tag.name}“ bearbeiten`}
					title="Bearbeiten"
				>
					<Pencil size={15} />
				</Button>
				<Button
					variant="danger-hint"
					iconOnly
					onclick={() => (confirmTag = tag)}
					aria-label={`„${tag.name}“ löschen`}
					title="Löschen"
				>
					<Trash2 size={15} />
				</Button>
			</li>
		{/each}
	</ul>
{/if}
