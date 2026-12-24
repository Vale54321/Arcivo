<script lang="ts">
	import { getSidebarContext } from '$lib/state/sidebar.svelte';
	import { Files, FolderOpen, Settings, Tag, Trash2, X, type LucideIcon } from '@lucide/svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { documentsHref, filterFromUrl } from '$lib/components/filters/document-filter';
	import { acceptsDocuments } from '@arcivo/api-contracts';
	import { findOpenFolder, type Folder } from '$lib/components/folders/folder';
	import FolderIcon from '$lib/components/folders/FolderIcon.svelte';
	import { folders } from '$lib/state/folders.svelte';
	import UserAvatar from '$lib/components/users/UserAvatar.svelte';
	import { savedSearches } from '$lib/state/saved-searches.svelte';
	import { currentUser } from '$lib/state/current-user';
	import { ArcivoLogo, Button, NavItem } from '@arcivo/ui-components';

	const sidebar = getSidebarContext();

	type MenuItem = {
		name: string;
		href?: '/documents/' | '/folders' | '/tags' | '/trash' | '/settings';
		icon: LucideIcon;
	};

	const navItems: MenuItem[] = [
		{
			name: 'Dokumente',
			icon: Files,
			href: '/documents/'
		},
		{ name: 'Ordner', icon: FolderOpen, href: '/folders' },
		{ name: 'Tags', icon: Tag, href: '/tags' },
		{ name: 'Papierkorb', icon: Trash2, href: '/trash' }
	];

	function handleWindowKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape' && sidebar.isOpen) {
			sidebar.close();
		}
	}

	const accountName = $derived($currentUser?.displayName || 'Konto');
	const accountIsActive = $derived(page.url.pathname.startsWith('/account'));
	const settingsIsActive = $derived(page.url.pathname.startsWith('/settings'));

	const openFolder = $derived(
		isActivePath('/documents/')
			? findOpenFolder(filterFromUrl(page.url), savedSearches.all)
			: undefined
	);
	/** The pinned folder under the dragged document. */
	let dropTarget = $state<string | null>(null);

	function isTarget(folder: Folder): boolean {
		return folders.dragged !== null && acceptsDocuments(folder.filter);
	}

	function onDragOver(event: DragEvent, folder: Folder) {
		if (!isTarget(folder)) return;
		event.preventDefault();
		if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
		dropTarget = folder.id;
	}

	function onDragLeave(event: DragEvent, folder: Folder) {
		// Moving over the text inside of the item also counts as leaving it.
		const inside = (event.currentTarget as Element).contains(event.relatedTarget as Node | null);
		if (!inside && dropTarget === folder.id) dropTarget = null;
	}

	function onDrop(event: DragEvent, folder: Folder) {
		const doc = folders.dragged;
		dropTarget = null;
		if (!doc || !isTarget(folder)) return;
		event.preventDefault();
		folders.dragged = null;
		void folders.drop(folder, doc);
	}

	function isActivePath(path: string): boolean {
		// The start page shows the documents as well.
		if (path === '/documents/' && page.url.pathname === '/') return true;
		return page.url.pathname.startsWith(path);
	}

	function isActive(href?: string): boolean {
		if (!href) return false;
		if (href === '/documents/' && openFolder) return false;
		// A pinned folder is marked itself.
		if (href === '/folders' && openFolder && !openFolder.pinned) return true;
		return href === '/' ? page.url.pathname === '/' : isActivePath(href);
	}
</script>

<svelte:window onkeydown={handleWindowKeydown} />

{#if sidebar.isOpen}
	<div
		class="fixed inset-0 z-20 bg-black/30 lg:hidden"
		role="presentation"
		onclick={() => sidebar.close()}
	></div>
{/if}

<nav
	class="fixed inset-y-0 left-0 z-30 flex h-full w-56 shrink-0 flex-col border-r border-neutral-200 bg-neutral-50 py-4 transition-transform duration-200 lg:relative lg:flex lg:translate-x-0 dark:border-neutral-800 dark:bg-neutral-950 {sidebar.isOpen
		? 'translate-x-0'
		: '-translate-x-full lg:translate-x-0'}"
>
	<div class="mb-6 flex items-center justify-between px-4">
		<a href={resolve('/documents/')}>
			<ArcivoLogo size="md" />
		</a>
		<Button
			variant="ghost"
			iconOnly
			size="sm"
			onclick={() => sidebar.close()}
			aria-label="Close sidebar"
			class="lg:hidden"
		>
			<X size={16} />
		</Button>
	</div>

	<ul class="flex shrink-0 flex-col gap-0.5 px-2">
		{#each navItems as item (item.name)}
			{@const Icon = item.icon}
			<li>
				<NavItem
					label={item.name}
					href={item.href ? resolve(item.href) : undefined}
					active={isActive(item.href)}
				>
					{#snippet leading()}
						<Icon size={18} />
					{/snippet}
				</NavItem>
			</li>
		{/each}
	</ul>

	{#if savedSearches.pinned.length > 0}
		<section aria-labelledby="pinned-folders" class="mt-6 flex min-h-0 flex-col">
			<h2
				id="pinned-folders"
				class="px-5 pb-1.5 text-xs font-medium text-neutral-400 dark:text-neutral-500"
			>
				{folders.dragged ? 'In einen Ordner ziehen' : 'Angeheftete Ordner'}
			</h2>
			<ul class="flex flex-col gap-0.5 overflow-y-auto px-2 pb-2">
				{#each savedSearches.pinned as folder (folder.id)}
					<!-- On small screens the navigation covers the results. -->
					<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
					<li
						onclick={() => sidebar.close()}
						ondragover={(event) => onDragOver(event, folder)}
						ondragleave={(event) => onDragLeave(event, folder)}
						ondrop={(event) => onDrop(event, folder)}
						class="rounded-lg transition-colors {dropTarget === folder.id
							? 'bg-red-100 ring-2 ring-red-500 ring-inset dark:bg-red-950'
							: isTarget(folder)
								? 'ring-1 ring-neutral-300 ring-inset dark:ring-neutral-700'
								: folders.dragged
									? 'opacity-40'
									: ''}"
					>
						<NavItem
							label={folder.name}
							href={documentsHref(folder.filter)}
							active={folder.id === openFolder?.id}
							title={folder.name}
						>
							{#snippet leading()}<FolderIcon {folder} />{/snippet}
						</NavItem>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	<ul
		class="mt-auto flex shrink-0 flex-col gap-0.5 border-t border-neutral-200 px-2 pt-4 dark:border-neutral-800"
	>
		<li>
			<NavItem label="Einstellungen" href={resolve('/settings')} active={settingsIsActive}>
				{#snippet leading()}
					<Settings size={18} />
				{/snippet}
			</NavItem>
		</li>
		<li class="mt-2 min-w-0">
			<a
				href={resolve('/account')}
				class="flex min-w-0 items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors {accountIsActive
					? 'bg-neutral-200 font-medium text-neutral-900 dark:bg-neutral-800 dark:text-neutral-100'
					: 'text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-800/60 dark:hover:text-neutral-200'}"
			>
				<UserAvatar name={accountName} pictureUrl={$currentUser?.pictureUrl} />
				<span class="min-w-0 flex-1 truncate" title={accountName}>{accountName}</span>
			</a>
		</li>
	</ul>
</nav>
