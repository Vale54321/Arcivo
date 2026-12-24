<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { navigating, page } from '$app/state';
	import { onMount } from 'svelte';
	import './layout.css';
	import AppHeader from '$lib/components/AppHeader.svelte';
	import SideNav from '$lib/components/SideNav.svelte';
	import FolderNotice from '$lib/components/folders/FolderNotice.svelte';
	import DocumentViewer from '$lib/components/documents/DocumentViewer.svelte';
	import { api, type DocumentDetails } from '$lib/api';
	import { documentViewer } from '$lib/stores';
	import { updateRecentDocument } from '$lib/state/recent-documents';
	import { documentList } from '$lib/state/document-list.svelte';
	import { folders } from '$lib/state/folders.svelte';
	import { savedSearches } from '$lib/state/saved-searches.svelte';
	import { tagsState } from '$lib/state/tags.svelte';
	import { setSidebarContext } from '$lib/state/sidebar.svelte';
	import { setThemeContext } from '$lib/state/theme.svelte';
	import { events } from '$lib/events';
	import { accessToken, getAccessToken, setAccessToken } from '$lib/auth';
	import { clearCurrentUser, setCurrentUser } from '$lib/state/current-user';

	let { children } = $props();
	let authInitializationPending = $state(true);

	setSidebarContext();
	setThemeContext();
	const isLoginRoute = $derived(page.url.pathname === '/login/');
	const isScrollablePage = $derived(
		page.url.pathname.startsWith('/account') || page.url.pathname.startsWith('/settings')
	);

	// Stays the same when the access token is renewed.
	const isLoggedIn = $derived(Boolean($accessToken));

	$effect(() => {
		if (!isLoggedIn) {
			clearCurrentUser();
			tagsState.reset();
			savedSearches.reset();
			folders.reset();
			documentList.reset();
			return;
		}

		// The navigation shows the pinned folders and their colors. Without them it still works.
		void savedSearches.load().catch(() => undefined);
		void tagsState.load().catch(() => undefined);

		void api.getCurrentUser().then(setCurrentUser).catch(clearCurrentUser);
	});

	$effect(() => {
		if (!authInitializationPending && !isLoggedIn && !isLoginRoute) {
			void goto(resolve('/login'), { replaceState: true });
		}
		if (isLoggedIn && isLoginRoute) {
			void goto(resolve('/'), { replaceState: true });
		}
	});

	$effect(() => {
		if (!isLoggedIn || isLoginRoute) return;
		events.connect();
		return () => events.disconnect();
	});

	function closeDocumentViewer() {
		documentViewer.set(null);
		// Right after a click the address of the document may still be on its way. It
		// would open the viewer again.
		const path = navigating.to?.url.pathname ?? page.url.pathname;
		if (path.startsWith('/documents/')) {
			void goto(resolve('/documents/') + page.url.search, { replaceState: true });
		}
	}

	function onDocumentSaved(doc: DocumentDetails) {
		documentViewer.update((request) =>
			request?.doc.id === doc.id ? { ...request, doc } : request
		);
		documentList.update(doc);
		updateRecentDocument(doc);
	}

	async function initializeAuth() {
		// After a login at another provider there is a session, but no token yet.
		if (!getAccessToken() && (await api.refreshSession()) !== 'renewed') {
			await api
				.developmentLogin()
				.then(({ accessToken }) => setAccessToken(accessToken))
				.catch(() => undefined);
		}
		authInitializationPending = false;
	}

	onMount(() => {
		void initializeAuth().finally(() => {
			const splash = document.getElementById('arcivo-splash');
			if (!splash) return;
			requestAnimationFrame(() => {
				splash.classList.add('opacity-0', 'pointer-events-none');
				window.setTimeout(() => splash.remove(), 250);
			});
		});
	});
</script>

<svelte:head>
	<link rel="icon" href="/favicon.svg" />
	<title>Arcivo</title>
</svelte:head>

{#if isLoginRoute}
	{@render children()}
{:else if !authInitializationPending}
	<div class="flex h-screen overflow-hidden">
		<SideNav />

		<div class="flex flex-1 flex-col overflow-hidden">
			<AppHeader />
			<main class="flex flex-1 flex-col overflow-hidden">
				<div
					class="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 py-6 sm:px-6 lg:px-8 {isScrollablePage
						? 'overflow-y-auto'
						: 'overflow-hidden'}"
				>
					{@render children()}
				</div>
			</main>
		</div>
	</div>
	<FolderNotice />
{/if}

{#if $documentViewer}
	{#key $documentViewer.doc.id}
		<DocumentViewer
			doc={$documentViewer.doc}
			searchQuery={$documentViewer.searchQuery}
			{onDocumentSaved}
			onClose={closeDocumentViewer}
		/>
	{/key}
{/if}
