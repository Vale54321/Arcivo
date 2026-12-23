<script lang="ts">
	import { SETTING_SECTIONS, type SettingSection } from '@arcivo/api-contracts';
	import { Area, Header, Spinner } from '@arcivo/ui-components';
	import { onMount } from 'svelte';
	import { ApiError, api, type ServerSettings } from '$lib/api';
	import Notice from '$lib/components/Notice.svelte';
	import ProviderSetup from '$lib/components/settings/ProviderSetup.svelte';
	import SettingsSection from '$lib/components/settings/SettingsSection.svelte';
	import SettingsTabs from '$lib/components/settings/SettingsTabs.svelte';

	/** Sections of login providers that send the user to another page. */
	const REDIRECT_PROVIDERS: Partial<Record<SettingSection, string>> = { oidc: 'oidc' };

	let current = $state<ServerSettings | null>(null);
	let error = $state('');

	onMount(async () => {
		try {
			current = await api.getSettings();
		} catch (cause) {
			error =
				cause instanceof ApiError && cause.status === 403
					? 'Nur Administratoren können die Server-Einstellungen sehen.'
					: 'Die Server-Einstellungen konnten nicht geladen werden.';
		}
	});
</script>

<svelte:head>
	<title>Server-Einstellungen · Arcivo</title>
</svelte:head>

<div class="mx-auto w-full max-w-3xl">
	<Header
		level={1}
		title="Einstellungen"
		description="Diese Einstellungen gelten für alle Benutzer von Arcivo."
	/>
	<SettingsTabs />

	{#if error}
		<Notice kind="error">{error}</Notice>
	{:else if !current}
		<div class="flex min-h-48 items-center justify-center">
			<Spinner size={24} class="text-neutral-400" />
		</div>
	{:else}
		<div class="space-y-6">
			{#if current.uiConfigDisabled}
				<Notice kind="info">
					Diese Einstellungen kommen aus Umgebungsvariablen und können hier nur angesehen werden.
					Zum Ändern passe die Compose-Datei an und starte Arcivo neu. Um sie hier zu bearbeiten,
					entferne <code>ARCIVO_UI_CONFIG_DISABLED</code>.
				</Notice>
			{/if}

			{#each SETTING_SECTIONS as section (section)}
				{@const provider = REDIRECT_PROVIDERS[section]}
				<SettingsSection {section} {current} onChange={(settings) => (current = settings)}>
					{#snippet extra(changes)}
						{#if provider && current}<ProviderSetup {provider} {current} {changes} />{/if}
					{/snippet}
				</SettingsSection>
			{/each}

			<Area
				title="System"
				description="Diese Werte braucht Arcivo schon beim Start. Sie lassen sich nur mit Umgebungsvariablen ändern."
			>
				<dl class="divide-y divide-neutral-200 text-sm dark:divide-neutral-800">
					{#each current.system as { env, value } (env)}
						<div class="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2 first:pt-0 last:pb-0">
							<dt class="text-neutral-500 dark:text-neutral-400"><code>{env}</code></dt>
							<dd class="break-all text-neutral-900 dark:text-neutral-100">
								{value === null ? '••••••••' : String(value)}
							</dd>
						</div>
					{/each}
				</dl>
			</Area>
		</div>
	{/if}
</div>
