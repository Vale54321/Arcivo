<script lang="ts">
	import { Folder } from '@lucide/svelte';
	import type { Document, MatchType } from '$lib/api';
	import DocumentTags from '$lib/components/documents/DocumentTags.svelte';
	import {
		displayTitle,
		formatSize,
		mimeIcon
	} from '$lib/components/documents/document-formatters';
	import { foldersState } from '$lib/state/folders.svelte';
	import { ActionItem } from '@arcivo/ui-components';

	interface Props {
		doc: Document;
		matchType?: MatchType;
		searchTerm?: string;
		highlighted?: boolean;
		onSelect: (doc: Document) => void;
	}

	let { doc, matchType, searchTerm = '', highlighted = false, onSelect }: Props = $props();

	let Icon = $derived(mimeIcon(doc.mimeType));
	let showContentBadge = $derived(matchType === 'content' || matchType === 'both');
	let title = $derived(displayTitle(doc));
	let titleParts = $derived.by(() => {
		const term = searchTerm.trim();
		if (!term) return [{ text: title, highlighted: false }];

		const parts: { text: string; highlighted: boolean }[] = [];
		const expression = new RegExp(escapeRegExp(term), 'gi');
		let lastIndex = 0;
		let match: RegExpExecArray | null;

		while ((match = expression.exec(title))) {
			if (match.index > lastIndex) {
				parts.push({ text: title.slice(lastIndex, match.index), highlighted: false });
			}
			parts.push({ text: match[0], highlighted: true });
			lastIndex = match.index + match[0].length;
		}

		if (lastIndex < title.length) {
			parts.push({ text: title.slice(lastIndex), highlighted: false });
		}

		return parts.length ? parts : [{ text: title, highlighted: false }];
	});

	function escapeRegExp(value: string): string {
		return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	}
</script>

<li>
	<ActionItem active={highlighted} onclick={() => onSelect(doc)}>
		{#snippet leading()}
			<Icon size={16} />
		{/snippet}
		{#each titleParts as part, index (index)}
			{#if part.highlighted}
				<span class="font-semibold text-red-600 dark:text-red-400">{part.text}</span>
			{:else}
				{part.text}
			{/if}
		{/each}
		{#if doc.title}
			<span class="block truncate text-xs text-neutral-500 dark:text-neutral-400">{doc.name}</span>
		{/if}
		{#if foldersState.find(doc.folderId)}
			<span
				class="flex items-center gap-1 text-xs text-neutral-500 dark:text-neutral-400"
				title="Ordner"
			>
				<Folder size={12} class="shrink-0" aria-hidden="true" />
				<span class="truncate">{foldersState.label(doc.folderId)}</span>
			</span>
		{/if}
		{#snippet trailing()}
			{#if doc.tags.length > 0}
				<span class="hidden max-w-40 sm:block"><DocumentTags tags={doc.tags} max={1} /></span>
			{/if}
			{#if showContentBadge}
				<span
					class="rounded bg-red-100 px-1.5 py-0.5 font-mono text-xs text-red-600 dark:bg-red-950 dark:text-red-400"
				>
					Inhalt
				</span>
			{:else if matchType === 'metadata'}
				<span
					class="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-xs text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"
				>
					Metadaten
				</span>
			{/if}
			<span class="text-xs text-neutral-400">{formatSize(doc.size)}</span>
		{/snippet}
	</ActionItem>
</li>
