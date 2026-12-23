<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { getSidebarContext } from '$lib/state/sidebar.svelte';
	import { getThemeContext } from '$lib/state/theme.svelte';
	import { uploadOpen } from '$lib/stores';
	import { Menu, Moon, Search, Sun, SunMoon, Upload } from '@lucide/svelte';
	import { Button } from '@arcivo/ui-components';
	import SearchModal from './SearchModal.svelte';

	const sidebar = getSidebarContext();
	const theme = getThemeContext();
	let searchModal = $state<SearchModal | null>(null);
	const NEXT_THEME_MESSAGE = {
		system: 'Helles Erscheinungsbild verwenden',
		light: 'Dunkles Erscheinungsbild verwenden',
		dark: 'Erscheinungsbild des Systems verwenden'
	};
	const themeMessage = $derived(NEXT_THEME_MESSAGE[theme.current]);

	async function openUpload() {
		uploadOpen.set(true);
		if (page.url.pathname !== '/') {
			await goto(resolve('/'));
		}
	}
</script>

<header
	class="flex h-14 shrink-0 items-center border-b border-neutral-200 bg-white px-4 dark:border-neutral-800 dark:bg-neutral-950"
>
	<!-- Burger menu -->
	<Button
		variant="ghost"
		iconOnly
		size="sm"
		onclick={() => sidebar.toggle()}
		class="mr-3 lg:hidden"
		aria-label="Open sidebar"
	>
		<Menu size={20} />
	</Button>

	<div class="flex flex-1 items-center justify-center">
		<button
			type="button"
			onclick={() => searchModal?.open()}
			class="flex w-full max-w-md cursor-text items-center gap-2 rounded-md border border-neutral-200 bg-neutral-50 px-3 py-1.5 text-sm text-neutral-400 transition-colors hover:border-red-400 hover:text-neutral-600 dark:border-neutral-700 dark:bg-neutral-900 dark:hover:border-red-800 dark:hover:text-neutral-300"
			aria-label="Dokumente suchen"
		>
			<Search size={14} />
			<span class="flex-1 text-left">Suchen</span>
			<kbd
				class="hidden items-center rounded border border-neutral-300 bg-neutral-100 px-1.5 py-0.5 font-mono text-xs text-neutral-400 sm:inline-flex dark:border-neutral-600 dark:bg-neutral-800"
			>
				Ctrl K
			</kbd>
		</button>
	</div>

	<!-- Theme toggle -->
	<Button
		variant="ghost"
		iconOnly
		onclick={theme.toggle}
		class="ml-3"
		aria-label={themeMessage}
		title={themeMessage}
	>
		{#if theme.current === 'system'}
			<SunMoon size={18} />
		{:else if theme.current === 'light'}
			<Moon size={18} />
		{:else}
			<Sun size={18} />
		{/if}
	</Button>

	<Button
		type="button"
		variant="primary"
		onclick={() => void openUpload()}
		aria-label="Hochladen"
		class="ml-2"
	>
		<Upload size={15} />
		<span class="hidden sm:inline">Hochladen</span>
	</Button>
</header>

<SearchModal bind:this={searchModal} />
