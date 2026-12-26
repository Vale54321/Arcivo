<script lang="ts">
	import { Header } from '@arcivo/ui-components';
	import Notice from '$lib/components/Notice.svelte';
	import SettingsTabs from '$lib/components/settings/SettingsTabs.svelte';
	import AdminUserManagement from '$lib/components/users/AdminUserManagement.svelte';
	import { currentUser } from '$lib/state/current-user';
</script>

<svelte:head>
	<title>Benutzerverwaltung · Arcivo</title>
</svelte:head>

<div class="mx-auto w-full max-w-3xl">
	<Header level={1} title="Einstellungen" description="Verwalte, wer Arcivo benutzen darf." />
	<SettingsTabs />

	<!-- Administrators can also remove their own role here. -->
	{#if $currentUser && !$currentUser.isAdmin}
		<Notice kind="error">Nur Administratoren können Benutzer verwalten.</Notice>
	{:else}
		<AdminUserManagement />
	{/if}
</div>
