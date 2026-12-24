<script lang="ts">
	import { getSidebarContext } from '$lib/state/sidebar.svelte';
	import {
		Bookmark,
		Files,
		Folder,
		FolderOpen,
		Settings,
		Tag,
		Trash2,
		X,
		type LucideIcon
	} from '@lucide/svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import {
		documentsHref,
		filterFromUrl,
		isSameFilter
	} from '$lib/components/filters/document-filter';
	import UserAvatar from '$lib/components/users/UserAvatar.svelte';
	import { FOLDER_COLOR_STYLES } from '$lib/components/folders/folder-colors';
	import { foldersState } from '$lib/state/folders.svelte';
	import { savedSearches } from '$lib/state/saved-searches.svelte';
	import { currentUser } from '$lib/state/current-user';
	import { ArcivoLogo, Button, NavItem } from '@arcivo/ui-components';

	const sidebar = getSidebarContext();

	type MenuItem = {
		name: string;
		href: '/' | '/documents/' | '/tags' | '/trash';
		icon: LucideIcon;
	};

	const navItems: MenuItem[] = [
		{ name: 'Ordner', icon: FolderOpen, href: '/' },
		{ name: 'Dokumente', icon: Files, href: '/documents/' },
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

	const filter = $derived(
		page.url.pathname.startsWith('/documents/') ? filterFromUrl(page.url) : {}
	);
	const activeSearch = $derived(
		savedSearches.pinned.find((search) => isSameFilter(search.filter, filter))
	);
	/** The folder on the shelf that contains the open one. */
	const activeFolder = $derived(foldersState.path(filter.folder)[0]);

	function isActive(href: MenuItem['href']): boolean {
		// The searches and folders have their own entries.
		if (activeSearch || activeFolder) return false;
		if (href === '/') return page.url.pathname === '/' || Boolean(filter.unfiled);
		return page.url.pathname.startsWith(href) && !filter.unfiled;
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
		<a href={resolve('/')}>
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
				<NavItem label={item.name} href={resolve(item.href)} active={isActive(item.href)}>
					{#snippet leading()}
						<Icon size={18} />
					{/snippet}
				</NavItem>
			</li>
		{/each}
	</ul>

	<div class="mt-6 flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto pb-2">
		{#if foldersState.all.length > 0}
			<section aria-labelledby="shelf-folders">
				<h2
					id="shelf-folders"
					class="px-5 pb-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400"
				>
					Deine Ordner
				</h2>
				<ul class="flex flex-col gap-0.5 px-2">
					{#each foldersState.children(null) as folder (folder.id)}
						<!-- On small screens the navigation covers the folder. -->
						<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
						<li onclick={() => sidebar.close()}>
							<NavItem
								label={folder.name}
								href={documentsHref({ folder: folder.id })}
								active={!activeSearch && folder.id === activeFolder?.id}
								title={folder.name}
							>
								{#snippet leading()}
									<Folder
										size={18}
										fill="currentColor"
										fill-opacity={0.25}
										class={FOLDER_COLOR_STYLES[folder.color].icon}
									/>
								{/snippet}
							</NavItem>
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		{#if savedSearches.pinned.length > 0}
			<section aria-labelledby="pinned-searches">
				<h2
					id="pinned-searches"
					class="px-5 pb-1.5 text-xs font-medium text-neutral-400 dark:text-neutral-500"
				>
					Gespeicherte Suchen
				</h2>
				<ul class="flex flex-col gap-0.5 px-2">
					{#each savedSearches.pinned as search (search.id)}
						<!-- On small screens the navigation covers the results. -->
						<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
						<li onclick={() => sidebar.close()}>
							<NavItem
								label={search.name}
								href={documentsHref(search.filter)}
								active={search.id === activeSearch?.id}
								title={search.name}
							>
								{#snippet leading()}<Bookmark size={18} />{/snippet}
							</NavItem>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	</div>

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
