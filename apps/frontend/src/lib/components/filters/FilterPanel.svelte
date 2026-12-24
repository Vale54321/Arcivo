<script lang="ts">
	import { X } from '@lucide/svelte';
	import { DOCUMENT_TYPES } from '@arcivo/api-contracts';
	import { Button, Input, Overlay } from '@arcivo/ui-components';
	import type { DocumentFilter, DocumentType } from '$lib/api';
	import { TAG_COLOR_STYLES } from '$lib/components/tags/tag-colors';
	import { tagsState } from '$lib/state/tags.svelte';
	import DateRangeFilter from './DateRangeFilter.svelte';
	import {
		describeFilter,
		placeOf,
		withoutPlace,
		fromMegabytes,
		STATE_LABELS,
		toggled,
		toMegabytes,
		TYPE_LABELS
	} from './document-filter';
	import SegmentedControl from './SegmentedControl.svelte';
	import ToggleChip from './ToggleChip.svelte';

	/** Every change applies at once, so there is nothing to confirm or to lose. */
	let {
		filter,
		resultLabel,
		loading,
		onChange,
		onClose
	}: {
		filter: DocumentFilter;
		resultLabel: string;
		loading: boolean;
		onChange: (filter: DocumentFilter) => void;
		onClose: () => void;
	} = $props();

	const uid = $props.id();
	const TAG_SEARCH_FROM = 12;
	const types = Object.keys(DOCUMENT_TYPES) as DocumentType[];
	const extensions = Object.values(DOCUMENT_TYPES).flatMap((type) => [...type.extensions]);

	let tagQuery = $state('');
	let shownTags = $derived(
		tagsState.all.filter(
			({ id, name }) =>
				filter.tags?.includes(id) || name.toLowerCase().includes(tagQuery.trim().toLowerCase())
		)
	);
	let active = $derived(
		describeFilter({ ...withoutPlace(filter), q: undefined }, tagsState.all).length > 0
	);

	const patch = (changes: Partial<DocumentFilter>) => onChange({ ...filter, ...changes });
</script>

{#snippet heading(text: string)}
	<h3 class="mb-2 text-sm font-semibold text-neutral-900 dark:text-neutral-100">{text}</h3>
{/snippet}

<Overlay
	open
	{onClose}
	modal
	ariaLabel="Filter"
	backdrop="transparent"
	surfaceClass="inset-x-0 bottom-0 flex max-h-[85dvh] flex-col rounded-b-none shadow-2xl sm:inset-y-0 sm:right-0 sm:left-auto sm:max-h-none sm:w-96 sm:rounded-none"
>
	<div
		class="flex shrink-0 items-center gap-2 border-b border-neutral-200 py-3 pr-3 pl-5 dark:border-neutral-800"
	>
		<h2 class="flex-1 text-base font-semibold text-neutral-900 dark:text-neutral-100">Filter</h2>
		{#if active}
			<Button
				variant="ghost"
				size="sm"
				onclick={() => onChange({ ...placeOf(filter), q: filter.q, sort: filter.sort })}
			>
				Zurücksetzen
			</Button>
		{/if}
		<Button variant="ghost" iconOnly onclick={onClose} aria-label="Filter schließen">
			<X size={16} />
		</Button>
	</div>

	<div class="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto overscroll-contain px-5 py-5">
		<section aria-label="Tags">
			{@render heading('Tags')}
			{#if tagsState.all.length >= TAG_SEARCH_FROM}
				<Input
					variant="search"
					bind:value={tagQuery}
					placeholder="Tag suchen"
					aria-label="Tag suchen"
					containerClass="mb-3"
				/>
			{/if}
			<div class="-m-1 flex max-h-56 flex-wrap gap-2 overflow-y-auto p-1">
				<ToggleChip
					pressed={filter.untagged === true}
					onToggle={() =>
						patch({
							untagged: filter.untagged ? undefined : true,
							tags: undefined
						})}
				>
					Ohne Tags
				</ToggleChip>
				{#each shownTags as tag (tag.id)}
					<ToggleChip
						pressed={filter.tags?.includes(tag.id) ?? false}
						count={tag.documentCount}
						onToggle={() => patch({ tags: toggled(filter.tags, tag.id), untagged: undefined })}
					>
						<span class="size-2.5 shrink-0 rounded-full {TAG_COLOR_STYLES[tag.color].dot}"></span>
						<span class="truncate">{tag.name}</span>
					</ToggleChip>
				{/each}
			</div>
			{#if filter.tags && filter.tags.length > 1}
				<div class="mt-3">
					<SegmentedControl
						label="Mehrere Tags"
						value={filter.tagMode ?? 'all'}
						options={[
							{ value: 'all', label: 'Alle Tags' },
							{ value: 'any', label: 'Einer genügt' }
						]}
						onChange={(mode) => patch({ tagMode: mode === 'any' ? 'any' : undefined })}
					/>
				</div>
			{/if}
		</section>

		<section aria-label="Dateityp">
			{@render heading('Dateityp')}
			<div class="flex flex-wrap gap-2">
				{#each types as type (type)}
					<ToggleChip
						pressed={filter.types?.includes(type) ?? false}
						onToggle={() => patch({ types: toggled(filter.types, type), extensions: undefined })}
					>
						{TYPE_LABELS[type]}
					</ToggleChip>
				{/each}
			</div>
			<details class="mt-3" open={filter.extensions !== undefined}>
				<summary
					class="w-fit cursor-pointer rounded text-sm text-neutral-500 outline-none hover:text-neutral-800 focus-visible:ring-2 focus-visible:ring-red-500 dark:text-neutral-400 dark:hover:text-neutral-100"
				>
					Nach Dateiendung
				</summary>
				<!-- Replaces the types, because ".docx" and "PDF" together would match nothing. -->
				<div class="mt-3 flex flex-wrap gap-2">
					{#each extensions as extension (extension)}
						<ToggleChip
							pressed={filter.extensions?.includes(extension) ?? false}
							onToggle={() =>
								patch({ extensions: toggled(filter.extensions, extension), types: undefined })}
						>
							{extension}
						</ToggleChip>
					{/each}
				</div>
			</details>
		</section>

		<DateRangeFilter
			label="Dokumentdatum"
			range={{ from: filter.dateFrom, to: filter.dateTo }}
			onChange={({ from, to }) => patch({ dateFrom: from, dateTo: to })}
		/>
		<DateRangeFilter
			label="Hochgeladen"
			range={{ from: filter.uploadedFrom, to: filter.uploadedTo }}
			onChange={({ from, to }) => patch({ uploadedFrom: from, uploadedTo: to })}
		/>

		<fieldset>
			<legend class="mb-2 text-sm font-semibold text-neutral-900 dark:text-neutral-100">
				Größe in MB
			</legend>
			<div class="grid grid-cols-2 gap-3">
				<Input
					id="{uid}-min"
					label="Mindestens"
					inputmode="decimal"
					autocomplete="off"
					value={toMegabytes(filter.minSize).replace('.', ',')}
					onchange={(event) => patch({ minSize: fromMegabytes(event.currentTarget.value) })}
				/>
				<Input
					id="{uid}-max"
					label="Höchstens"
					inputmode="decimal"
					autocomplete="off"
					value={toMegabytes(filter.maxSize).replace('.', ',')}
					onchange={(event) => patch({ maxSize: fromMegabytes(event.currentTarget.value) })}
				/>
			</div>
		</fieldset>

		<section aria-label="Status">
			{@render heading('Status')}
			<SegmentedControl
				label="Status"
				value={filter.state ?? 'all'}
				options={[
					{ value: 'all', label: 'Alle' },
					{ value: 'ready', label: STATE_LABELS.ready },
					{ value: 'processing', label: STATE_LABELS.processing },
					{ value: 'failed', label: STATE_LABELS.failed }
				]}
				onChange={(state) => patch({ state: state === 'all' ? undefined : state })}
			/>
		</section>
	</div>

	<div
		class="shrink-0 border-t border-neutral-200 px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-neutral-800"
	>
		<Button variant="primary" onclick={onClose} class="w-full">
			<span aria-live="polite" class={loading ? 'opacity-60' : ''}>{resultLabel} anzeigen</span>
		</Button>
	</div>
</Overlay>
