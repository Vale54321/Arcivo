<script lang="ts">
	import { onMount } from 'svelte';
	import { Plus } from '@lucide/svelte';
	import { ApiError, type DocumentTag } from '$lib/api';
	import { suggestTags } from '$lib/components/documents/metadata-suggestions';
	import { tagsState } from '$lib/state/tags.svelte';
	import TagChip from './TagChip.svelte';
	import { suggestTagColor, TAG_COLOR_STYLES } from './tag-colors';

	let {
		id,
		selected,
		onChange,
		text = ''
	}: {
		id: string;
		selected: DocumentTag[];
		onChange: (tags: DocumentTag[]) => void;
		/** Text of the document. Tags that appear in it are suggested. */
		text?: string;
	} = $props();

	let query = $state('');
	let open = $state(false);
	let highlighted = $state(0);
	let creating = $state(false);
	let error = $state('');
	let input = $state<HTMLInputElement | null>(null);
	let container = $state<HTMLDivElement | null>(null);

	const normalize = (value: string) => value.trim().toLowerCase();
	let term = $derived(normalize(query));
	let available = $derived(
		tagsState.all.filter((tag) => !selected.some(({ id }) => id === tag.id))
	);
	let matches = $derived(available.filter(({ name }) => normalize(name).includes(term)));
	let canCreate = $derived(
		tagsState.loaded && term !== '' && !tagsState.all.some(({ name }) => normalize(name) === term)
	);
	let optionCount = $derived(matches.length + (canCreate ? 1 : 0));
	let suggestions = $derived(text ? suggestTags(text, available) : []);

	onMount(() => {
		void loadTags();
	});

	async function loadTags() {
		try {
			await tagsState.load();
		} catch {
			error = 'Die Tags konnten nicht geladen werden.';
		}
	}

	function add(tag: DocumentTag) {
		onChange([...selected, { id: tag.id, name: tag.name, color: tag.color }]);
		query = '';
		highlighted = 0;
		error = '';
	}

	async function create() {
		if (creating) return;
		creating = true;
		error = '';
		try {
			add(await tagsState.create({ name: query.trim(), color: suggestTagColor(tagsState.all) }));
		} catch (cause) {
			error =
				cause instanceof ApiError && cause.status === 409
					? 'Diesen Tag gibt es schon.'
					: 'Der Tag konnte nicht erstellt werden.';
			// Another device may have created it.
			void loadTags();
		} finally {
			creating = false;
			input?.focus();
		}
	}

	function choose(index: number) {
		const tag = matches[index];
		if (tag) add(tag);
		else if (canCreate) void create();
	}

	function onKeydown(event: KeyboardEvent) {
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			open = true;
			const step = event.key === 'ArrowDown' ? 1 : -1;
			if (optionCount > 0) highlighted = (highlighted + step + optionCount) % optionCount;
		} else if (event.key === 'Enter') {
			event.preventDefault();
			if (open) choose(highlighted);
		} else if (event.key === 'Backspace' && query === '' && selected.length > 0) {
			onChange(selected.slice(0, -1));
		} else if (event.key === 'Escape' && open) {
			// Closes only the list, not the dialog around it.
			event.stopPropagation();
			open = false;
		}
	}

	function onFocusOut(event: FocusEvent) {
		if (!container?.contains(event.relatedTarget as Node | null)) open = false;
	}
</script>

<div bind:this={container} onfocusout={onFocusOut}>
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<div
		class="flex min-h-10 w-full cursor-text flex-wrap items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-2 py-1.5 transition-[border-color,box-shadow] focus-within:border-red-500 focus-within:ring-2 focus-within:ring-red-500/20 dark:border-neutral-700 dark:bg-neutral-950 dark:focus-within:border-red-400 dark:focus-within:ring-red-400/20"
		onclick={(event) => {
			if (event.target === event.currentTarget) input?.focus();
		}}
	>
		{#each selected as tag (tag.id)}
			<TagChip
				{tag}
				size="md"
				onRemove={() => onChange(selected.filter((entry) => entry.id !== tag.id))}
			/>
		{/each}
		<input
			bind:this={input}
			bind:value={query}
			{id}
			type="text"
			role="combobox"
			autocomplete="off"
			maxlength={50}
			aria-expanded={open && optionCount > 0}
			aria-controls="{id}-options"
			aria-activedescendant={open && optionCount > 0 ? `${id}-option-${highlighted}` : undefined}
			placeholder={selected.length === 0 ? 'Tag suchen oder erstellen' : ''}
			onfocus={() => (open = true)}
			onclick={() => (open = true)}
			oninput={() => {
				open = true;
				highlighted = 0;
				error = '';
			}}
			onkeydown={onKeydown}
			class="h-6 min-w-24 flex-1 bg-transparent px-1 text-sm text-neutral-900 outline-none placeholder:text-neutral-400 dark:text-neutral-100"
		/>
	</div>

	{#if open && optionCount > 0}
		<!-- Part of the layout instead of floating, so that no dialog can cut it off. -->
		<ul
			id="{id}-options"
			role="listbox"
			aria-label="Tags"
			class="mt-1 max-h-48 overflow-y-auto rounded-lg border border-neutral-200 bg-white py-1 shadow-sm dark:border-neutral-700 dark:bg-neutral-900"
		>
			{#each matches as tag, index (tag.id)}
				<li
					id="{id}-option-{index}"
					role="option"
					aria-selected={index === highlighted}
					class="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm text-neutral-800 dark:text-neutral-100 {index ===
					highlighted
						? 'bg-neutral-100 dark:bg-neutral-800'
						: ''}"
					onpointermove={() => (highlighted = index)}
					onmousedown={(event) => event.preventDefault()}
					onclick={() => add(tag)}
					onkeydown={undefined}
				>
					<span class="size-2.5 shrink-0 rounded-full {TAG_COLOR_STYLES[tag.color].dot}"></span>
					<span class="min-w-0 flex-1 truncate">{tag.name}</span>
					<span class="text-xs text-neutral-400 tabular-nums">{tag.documentCount}</span>
				</li>
			{/each}
			{#if canCreate}
				<li
					id="{id}-option-{matches.length}"
					role="option"
					aria-selected={highlighted === matches.length}
					class="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm text-neutral-800 dark:text-neutral-100 {highlighted ===
					matches.length
						? 'bg-neutral-100 dark:bg-neutral-800'
						: ''}"
					onpointermove={() => (highlighted = matches.length)}
					onmousedown={(event) => event.preventDefault()}
					onclick={() => void create()}
					onkeydown={undefined}
				>
					<Plus size={14} class="shrink-0 text-neutral-400" />
					<span class="min-w-0 truncate">„{query.trim()}“ erstellen</span>
				</li>
			{/if}
		</ul>
	{/if}

	{#if suggestions.length > 0}
		<div class="mt-2 flex flex-wrap items-center gap-1.5">
			<span class="text-xs text-neutral-500 dark:text-neutral-400">Kommt im Text vor:</span>
			{#each suggestions as tag (tag.id)}
				<button
					type="button"
					onclick={() => add(tag)}
					aria-label={`Tag „${tag.name}“ hinzufügen`}
					class="inline-flex max-w-full cursor-pointer items-center gap-1 rounded-full border border-dashed border-neutral-300 px-2 py-0.5 text-xs text-neutral-600 transition-colors hover:border-neutral-400 hover:bg-neutral-50 dark:border-neutral-600 dark:text-neutral-300 dark:hover:bg-neutral-800"
				>
					<Plus size={11} class="shrink-0" />
					<span class="truncate">{tag.name}</span>
				</button>
			{/each}
		</div>
	{/if}

	{#if error}
		<p role="alert" class="mt-1.5 text-sm text-red-600 dark:text-red-400">{error}</p>
	{/if}
</div>
