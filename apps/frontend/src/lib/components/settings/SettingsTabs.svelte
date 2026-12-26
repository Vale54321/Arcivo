<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { currentUser } from '$lib/state/current-user';

	const tabs = [
		{ label: 'Dieses Gerät', href: resolve('/settings') },
		{ label: 'Server', href: resolve('/settings/server') },
		{ label: 'Benutzer', href: resolve('/settings/users') }
	];

	function isActive(href: string): boolean {
		return page.url.pathname.replace(/\/$/, '') === href.replace(/\/$/, '');
	}
</script>

<!-- Everybody else only has the settings of the device. -->
{#if $currentUser?.isAdmin}
	<nav
		aria-label="Einstellungen"
		class="mb-6 flex gap-1 border-b border-neutral-200 dark:border-neutral-800"
	>
		{#each tabs as { label, href } (href)}
			<a
				{href}
				aria-current={isActive(href) ? 'page' : undefined}
				class="-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors {isActive(href)
					? 'border-red-600 text-neutral-900 dark:border-red-500 dark:text-neutral-100'
					: 'border-transparent text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200'}"
			>
				{label}
			</a>
		{/each}
	</nav>
{/if}
