<script lang="ts">
	import { onMount } from 'svelte';
	import { Pencil, Pin, RefreshCw, Trash2 } from '@lucide/svelte';
	import { Button, Input, Modal, Spinner } from '@arcivo/ui-components';
	import { ApiError, type DocumentFilter, type SavedSearch } from '$lib/api';
	import { foldersState } from '$lib/state/folders.svelte';
	import { savedSearches } from '$lib/state/saved-searches.svelte';
	import { tagsState } from '$lib/state/tags.svelte';
	import { describeFilter, documentsHref, isSameFilter, SORT_LABELS } from './document-filter';

	let { filter, onClose }: { filter: DocumentFilter; onClose: () => void } = $props();

	const uid = $props.id();
	const MAX_NAME_LENGTH = 100;

	let current = $derived(summary(filter));
	let alreadySaved = $derived(
		savedSearches.all.some((search) => isSameFilter(search.filter, filter))
	);
	// Suggests the conditions as the name. The filter cannot change while the dialog is open.
	// svelte-ignore state_referenced_locally
	let name = $state(
		describeFilter(filter, tagsState.all, foldersState.all)
			.map(({ label }) => label.replaceAll(/[„“]/g, ''))
			.join(', ')
			.slice(0, MAX_NAME_LENGTH)
	);
	let pinned = $state(true);
	let nameError = $state('');
	let error = $state('');
	let busy = $state(false);
	let loadFailed = $state(false);
	/** The search whose row asks for a new name or a confirmation. */
	let row = $state.raw<{ id: string; mode: 'rename' | 'delete' | 'overwrite' } | null>(null);
	let newName = $state('');

	onMount(() => void load());

	async function load() {
		loadFailed = false;
		try {
			await savedSearches.load();
		} catch {
			loadFailed = true;
		}
	}

	function summary(value: DocumentFilter): string {
		const parts = describeFilter(value, tagsState.all, foldersState.all).map(({ label }) => label);
		if (value.sort) parts.push(SORT_LABELS[value.sort]);
		return parts.join(' · ');
	}

	/** Returns whether it worked. A name that is taken is reported at the given field. */
	async function run(action: () => Promise<void>, onNameTaken?: () => void): Promise<boolean> {
		if (busy) return false;
		busy = true;
		error = '';
		try {
			await action();
			return true;
		} catch (cause) {
			if (cause instanceof ApiError && cause.status === 409 && onNameTaken) onNameTaken();
			else error = 'Das hat nicht geklappt. Versuche es noch einmal.';
			return false;
		} finally {
			busy = false;
		}
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		nameError = name.trim() ? '' : 'Gib einen Namen ein.';
		if (nameError) return;
		const input = { name: name.trim(), filter, pinned };
		await run(
			() => savedSearches.create(input),
			() => (nameError = 'Diesen Namen gibt es schon.')
		);
	}

	async function rename(event: SubmitEvent, { id }: SavedSearch) {
		event.preventDefault();
		if (!newName.trim()) return;
		const done = await run(
			() => savedSearches.update(id, { name: newName.trim() }),
			() => (error = `„${newName.trim()}“ gibt es schon.`)
		);
		if (done) row = null;
	}

	async function confirm(search: SavedSearch) {
		const deleting = row?.mode === 'delete';
		const done = await run(() =>
			deleting ? savedSearches.remove(search.id) : savedSearches.update(search.id, { filter })
		);
		if (done) row = null;
	}
</script>

<Modal open {onClose} title="Gespeicherte Suchen" dismissOnEscape={!busy}>
	{#if current && !alreadySaved && savedSearches.loaded}
		<form
			onsubmit={save}
			novalidate
			class="flex flex-col gap-3 rounded-lg bg-neutral-50 p-4 dark:bg-neutral-800/50"
		>
			<Input
				id="{uid}-name"
				label="Aktuelle Suche speichern als"
				bind:value={name}
				error={nameError}
				hint={current}
				maxlength={MAX_NAME_LENGTH}
				autocomplete="off"
			/>
			<div class="flex flex-wrap items-center justify-between gap-3">
				<label
					class="flex cursor-pointer items-center gap-2 text-sm text-neutral-700 dark:text-neutral-300"
				>
					<input type="checkbox" bind:checked={pinned} class="size-4 accent-red-600" />
					In der Navigation anzeigen
				</label>
				<Button variant="primary" type="submit" loading={busy && row === null}>Speichern</Button>
			</div>
		</form>
	{/if}

	{#if error}
		<p role="alert" class="text-sm text-red-600 dark:text-red-400">{error}</p>
	{/if}

	{#if loadFailed}
		<div class="flex flex-col items-center gap-3 py-6 text-sm text-neutral-500">
			<p role="alert">Die gespeicherten Suchen konnten nicht geladen werden.</p>
			<Button onclick={() => void load()}>Erneut versuchen</Button>
		</div>
	{:else if !savedSearches.loaded}
		<div class="flex justify-center py-6 text-neutral-400"><Spinner size={20} /></div>
	{:else if savedSearches.all.length === 0}
		<p class="py-4 text-center text-sm text-neutral-500 dark:text-neutral-400">
			{current
				? 'Du hast noch keine Suche gespeichert.'
				: 'Filtere deine Dokumente. Danach kannst du die Suche hier speichern.'}
		</p>
	{:else}
		<ul class="-mx-2 flex flex-col gap-1">
			{#each savedSearches.all as search (search.id)}
				{@const active = isSameFilter(search.filter, filter)}
				<li class="rounded-lg px-2 py-2 {active ? 'bg-red-50 dark:bg-red-950/30' : ''}">
					{#if row?.id === search.id && row.mode === 'rename'}
						<form onsubmit={(event) => rename(event, search)} class="flex items-center gap-2">
							<!-- svelte-ignore a11y_autofocus -->
							<Input
								variant="bare"
								bind:value={newName}
								aria-label="Neuer Name"
								maxlength={MAX_NAME_LENGTH}
								autocomplete="off"
								autofocus
								containerClass="flex-1"
							/>
							<Button size="sm" onclick={() => (row = null)}>Abbrechen</Button>
							<Button size="sm" variant="primary" type="submit" loading={busy}>Umbenennen</Button>
						</form>
					{:else if row?.id === search.id}
						<div class="flex flex-wrap items-center justify-end gap-2">
							<p class="min-w-0 flex-1 text-sm break-words text-neutral-700 dark:text-neutral-200">
								{row.mode === 'delete'
									? `„${search.name}“ löschen?`
									: `„${search.name}“ durch die aktuelle Suche ersetzen?`}
							</p>
							<Button size="sm" onclick={() => (row = null)}>Abbrechen</Button>
							<Button
								size="sm"
								variant={row.mode === 'delete' ? 'danger' : 'primary'}
								loading={busy}
								onclick={() => void confirm(search)}
							>
								{row.mode === 'delete' ? 'Löschen' : 'Ersetzen'}
							</Button>
						</div>
					{:else}
						<div class="flex flex-wrap items-center gap-x-2 sm:flex-nowrap">
							<a
								href={documentsHref(search.filter)}
								onclick={onClose}
								aria-current={active ? 'true' : undefined}
								class="min-w-0 flex-1 basis-full rounded outline-none focus-visible:ring-2 focus-visible:ring-red-500 sm:basis-0"
							>
								<span
									class="block truncate text-sm font-medium text-neutral-900 dark:text-neutral-100"
								>
									{search.name}
								</span>
								<span class="block truncate text-xs text-neutral-500 dark:text-neutral-400">
									{summary(search.filter)}
								</span>
							</a>
							<div class="-ml-2 flex shrink-0 sm:ml-0">
								<Button
									variant="ghost"
									iconOnly
									onclick={() =>
										void run(() => savedSearches.update(search.id, { pinned: !search.pinned }))}
									aria-pressed={search.pinned}
									aria-label={`„${search.name}“ in der Navigation anzeigen`}
									title={search.pinned
										? 'Aus der Navigation entfernen'
										: 'In der Navigation anzeigen'}
								>
									<Pin
										size={15}
										class={search.pinned ? 'fill-current text-red-600 dark:text-red-400' : ''}
									/>
								</Button>
								{#if current && !active}
									<Button
										variant="ghost"
										iconOnly
										onclick={() => (row = { id: search.id, mode: 'overwrite' })}
										aria-label={`„${search.name}“ durch die aktuelle Suche ersetzen`}
										title="Durch die aktuelle Suche ersetzen"
									>
										<RefreshCw size={15} />
									</Button>
								{/if}
								<Button
									variant="ghost"
									iconOnly
									onclick={() => {
										newName = search.name;
										row = { id: search.id, mode: 'rename' };
									}}
									aria-label={`„${search.name}“ umbenennen`}
									title="Umbenennen"
								>
									<Pencil size={15} />
								</Button>
								<Button
									variant="danger-hint"
									iconOnly
									onclick={() => (row = { id: search.id, mode: 'delete' })}
									aria-label={`„${search.name}“ löschen`}
									title="Löschen"
								>
									<Trash2 size={15} />
								</Button>
							</div>
						</div>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}

	{#snippet footer()}
		<Button onclick={onClose}>Schließen</Button>
	{/snippet}
</Modal>
