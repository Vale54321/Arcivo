<script lang="ts">
	import { Download, ExternalLink, FileText, Tags, X } from '@lucide/svelte';
	import { Button } from '@arcivo/ui-components';

	let {
		documentName,
		detailsOpen,
		onToggleDetails,
		onOpenInNewTab,
		onDownload,
		onClose
	}: {
		documentName: string;
		detailsOpen: boolean;
		onToggleDetails: () => void;
		onOpenInNewTab: () => void;
		onDownload: () => void;
		onClose: () => void;
	} = $props();
</script>

<div class="flex h-14 items-center gap-3 px-3 sm:px-4">
	<span
		class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400"
	>
		<FileText size={17} />
	</span>
	<div class="min-w-0 flex-1">
		<h2 class="truncate text-sm font-semibold text-neutral-900 dark:text-neutral-100">
			{documentName}
		</h2>
		<p class="text-xs text-neutral-500 dark:text-neutral-400">PDF-Archivversion</p>
	</div>
	<Button
		variant={detailsOpen ? 'secondary' : 'ghost'}
		onclick={onToggleDetails}
		title="Titel, Tags und Notizen bearbeiten"
		aria-label="Details"
		aria-expanded={detailsOpen}
		class="px-2.5 sm:px-3"
	>
		<Tags size={17} />
		<span class="hidden sm:inline">Details</span>
	</Button>
	<Button
		type="button"
		variant="ghost"
		iconOnly
		size="sm"
		onclick={onOpenInNewTab}
		title="In neuem Tab öffnen"
		aria-label="In neuem Tab öffnen"
		class="hidden sm:inline-flex"
	>
		<ExternalLink size={17} />
	</Button>
	<Button
		type="button"
		variant="ghost"
		iconOnly
		size="sm"
		onclick={onDownload}
		title="PDF herunterladen"
		aria-label="PDF herunterladen"
		class="hidden sm:inline-flex"
	>
		<Download size={17} />
	</Button>
	<Button
		type="button"
		variant="ghost"
		iconOnly
		size="sm"
		onclick={onClose}
		title="Viewer schließen"
		aria-label="Viewer schließen"
	>
		<X size={19} />
	</Button>
</div>
