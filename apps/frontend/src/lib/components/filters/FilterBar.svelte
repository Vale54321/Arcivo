<script lang="ts">
	import { onDestroy, untrack } from 'svelte';
	import { ArrowDownUp, Bookmark, BookmarkCheck, SlidersHorizontal, X } from '@lucide/svelte';
	import { DEFAULT_DOCUMENT_SORT, DOCUMENT_SORTS } from '@arcivo/api-contracts';
	import { Button, Input } from '@arcivo/ui-components';
	import type { DocumentFilter, DocumentSort } from '$lib/api';
	import { TAG_COLOR_STYLES } from '$lib/components/tags/tag-colors';
	import { savedSearches } from '$lib/state/saved-searches.svelte';
	import { tagsState } from '$lib/state/tags.svelte';
	import {
		describeFilter,
		isSameFilter,
		placeOf,
		SORT_LABELS,
		withoutPlace
	} from './document-filter';
	import FilterPanel from './FilterPanel.svelte';
	import SavedSearchesModal from './SavedSearchesModal.svelte';

	const TYPING_DELAY_MS = 250;

	let {
		filter,
		resultLabel,
		loading,
		onChange
	}: {
		filter: DocumentFilter;
		resultLabel: string;
		loading: boolean;
		/** `replace` leaves out the browser history, for changes that come in quick succession. */
		onChange: (filter: DocumentFilter, options?: { replace?: boolean }) => void;
	} = $props();

	let text = $state('');
	let typingTimer: ReturnType<typeof setTimeout> | undefined;
	let panelOpen = $state(false);
	let savedOpen = $state(false);

	// The text has its own field, so it needs no chip.
	let parts = $derived(describeFilter({ ...withoutPlace(filter), q: undefined }, tagsState.all));
	let savedSearch = $derived(
		savedSearches.all.find((search) => isSameFilter(search.filter, filter))
	);

	// Back, links and saved searches change the text from outside.
	let appliedText = $derived(filter.q ?? '');
	$effect(() => {
		const applied = appliedText;
		untrack(() => {
			if (typingTimer === undefined && applied !== text.trim()) text = applied;
		});
	});
	onDestroy(() => clearTimeout(typingTimer));

	function applyText() {
		clearTimeout(typingTimer);
		typingTimer = undefined;
		const q = text.trim() || undefined;
		if (q !== filter.q) onChange({ ...filter, q }, { replace: true });
	}

	function onTextInput() {
		clearTimeout(typingTimer);
		typingTimer = setTimeout(applyText, TYPING_DELAY_MS);
	}

	/** Applies a change together with text that is still being typed. */
	function change(next: DocumentFilter, options?: { replace?: boolean }) {
		clearTimeout(typingTimer);
		typingTimer = undefined;
		onChange({ ...next, q: text.trim() || undefined }, options);
	}

	function clearAll() {
		text = '';
		change({ ...placeOf(filter), sort: filter.sort });
	}
</script>

<search class="mb-5 flex flex-col gap-3">
	<div class="flex flex-wrap gap-2">
		<Input
			variant="search"
			bind:value={text}
			oninput={onTextInput}
			onkeydown={(event) => event.key === 'Enter' && applyText()}
			placeholder="Dokumente filtern"
			aria-label="Dokumente filtern"
			maxlength={200}
			autocomplete="off"
			containerClass="min-w-full flex-1 sm:min-w-52"
		/>
		<div class="relative min-w-0 flex-1 sm:flex-none">
			<ArrowDownUp
				size={15}
				class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-neutral-400"
				aria-hidden="true"
			/>
			<select
				aria-label="Sortierung"
				value={filter.sort ?? DEFAULT_DOCUMENT_SORT}
				onchange={(event) => {
					const sort = event.currentTarget.value as DocumentSort;
					change({ ...filter, sort: sort === DEFAULT_DOCUMENT_SORT ? undefined : sort });
				}}
				class="h-10 w-full cursor-pointer appearance-none truncate rounded-lg border border-neutral-300 bg-white pr-3 pl-9 text-sm text-neutral-700 outline-none hover:bg-neutral-50 focus-visible:border-red-500 focus-visible:ring-2 focus-visible:ring-red-500/20 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-200 dark:hover:bg-neutral-900"
			>
				{#each DOCUMENT_SORTS as sort (sort)}
					<option value={sort}>{SORT_LABELS[sort]}</option>
				{/each}
			</select>
		</div>
		<Button
			variant="secondary"
			class="h-10"
			onclick={() => (panelOpen = true)}
			aria-haspopup="dialog"
			aria-label={parts.length > 0 ? `Filter, ${parts.length} aktiv` : 'Filter'}
		>
			<SlidersHorizontal size={15} />
			Filter
			{#if parts.length > 0}
				<span
					class="flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1.5 text-xs font-semibold text-white tabular-nums"
				>
					{parts.length}
				</span>
			{/if}
		</Button>
		<Button
			variant="secondary"
			class="h-10"
			iconOnly
			onclick={() => (savedOpen = true)}
			aria-haspopup="dialog"
			aria-label="Gespeicherte Suchen"
			title={savedSearch ? `Gespeichert als „${savedSearch.name}“` : 'Gespeicherte Suchen'}
		>
			{#if savedSearch}
				<BookmarkCheck size={16} class="text-red-600 dark:text-red-400" />
			{:else}
				<Bookmark size={16} />
			{/if}
		</Button>
	</div>

	{#if parts.length > 0 || filter.q}
		<div class="flex flex-wrap items-center gap-2">
			{#each parts as part (part.id)}
				<button
					type="button"
					onclick={() => change(part.without)}
					aria-label={`Filter „${part.label}“ entfernen`}
					class="inline-flex min-h-7 max-w-full cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-opacity outline-none hover:opacity-75 focus-visible:ring-2 focus-visible:ring-red-500 {TAG_COLOR_STYLES[
						part.color ?? 'gray'
					].chip}"
				>
					<span class="truncate">{part.label}</span>
					<X size={12} strokeWidth={2.5} class="shrink-0" aria-hidden="true" />
				</button>
			{/each}
			<button
				type="button"
				onclick={clearAll}
				class="min-h-7 cursor-pointer rounded px-1.5 text-xs font-medium text-neutral-500 underline-offset-2 hover:text-neutral-900 hover:underline dark:text-neutral-400 dark:hover:text-neutral-100"
			>
				Alles zurücksetzen
			</button>
			{#if !savedSearch}
				<button
					type="button"
					onclick={() => (savedOpen = true)}
					class="ml-auto inline-flex min-h-7 cursor-pointer items-center gap-1.5 rounded px-1.5 text-xs font-semibold text-red-600 underline-offset-2 hover:underline dark:text-red-400"
				>
					<Bookmark size={13} aria-hidden="true" />
					Suche speichern
				</button>
			{/if}
		</div>
	{/if}
</search>

{#if panelOpen}
	<FilterPanel
		{filter}
		{resultLabel}
		{loading}
		onChange={(next) => change(next, { replace: true })}
		onClose={() => (panelOpen = false)}
	/>
{/if}

{#if savedOpen}
	<SavedSearchesModal {filter} onClose={() => (savedOpen = false)} />
{/if}
