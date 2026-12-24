<script lang="ts">
	import { Area, Button } from '@arcivo/ui-components';
	import { onMount } from 'svelte';
	import { ApiError, api, type LinkedIdentity } from '$lib/api';
	import { providerName, type RedirectProvider } from '$lib/auth/provider-name';
	import { takeRedirectResult } from '$lib/auth/redirect-errors';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import Notice from '$lib/components/Notice.svelte';

	let { onUnlinked }: { onUnlinked?: () => void } = $props();

	let providers = $state<RedirectProvider[]>([]);
	let identities = $state<LinkedIdentity[]>([]);
	let error = $state('');
	let success = $state('');
	let linking = $state<string | null>(null);
	let unlinking = $state<LinkedIdentity | null>(null);
	let deleting = $state(false);

	const unlinkedProviders = $derived(
		providers.filter(({ id }) => !identities.some(({ provider }) => provider === id))
	);

	onMount(async () => {
		const result = takeRedirectResult();
		if (result.error) error = result.error;
		else if (result.linked) success = 'Die Anmeldung wurde verknüpft.';

		try {
			const [options, linked] = await Promise.all([api.getLoginOptions(), api.getIdentities()]);
			providers = options.redirectProviders;
			identities = linked;
		} catch {
			error = 'Verknüpfte Anmeldungen konnten nicht geladen werden.';
		}
	});

	function formatDate(value: string): string {
		return new Date(value).toLocaleDateString('de-DE', { dateStyle: 'medium' });
	}

	async function link(provider: RedirectProvider) {
		error = '';
		success = '';
		linking = provider.id;
		try {
			window.location.assign((await api.linkProvider(provider.id)).url);
		} catch {
			error = `${provider.name} ist derzeit nicht erreichbar.`;
			linking = null;
		}
	}

	async function unlink() {
		if (!unlinking || deleting) return;
		error = '';
		success = '';
		deleting = true;
		try {
			const { id } = unlinking;
			await api.deleteIdentity(id);
			identities = identities.filter((identity) => identity.id !== id);
			success = 'Die Verknüpfung wurde entfernt.';
			onUnlinked?.();
		} catch (cause) {
			error =
				cause instanceof ApiError && cause.status === 409
					? 'Das ist deine einzige Möglichkeit, dich anzumelden. Lass dir zuerst ein Passwort einrichten.'
					: 'Die Verknüpfung konnte nicht entfernt werden.';
		} finally {
			deleting = false;
			unlinking = null;
		}
	}
</script>

{#if providers.length > 0 || identities.length > 0 || error}
	<div class="mt-6">
		<Area
			title="Verknüpfte Anmeldungen"
			description="Melde dich ohne Arcivo-Passwort über einen anderen Anbieter an."
		>
			<div class="space-y-4">
				{#each identities as identity (identity.id)}
					<div class="flex items-center justify-between gap-4">
						<div class="min-w-0">
							<p class="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100">
								{providerName(providers, identity.provider)}
							</p>
							<p class="truncate text-sm text-neutral-500 dark:text-neutral-400">
								{identity.label ?? 'Verknüpft'} · {identity.lastLoginAt
									? `zuletzt am ${formatDate(identity.lastLoginAt)}`
									: `seit ${formatDate(identity.createdAt)}`}
							</p>
						</div>
						<Button
							variant="danger-hint"
							onclick={() => (unlinking = identity)}
							aria-label="Verknüpfung mit {providerName(providers, identity.provider)} entfernen"
						>
							Entfernen
						</Button>
					</div>
				{/each}
				{#each unlinkedProviders as provider (provider.id)}
					<Button
						variant="outline"
						onclick={() => void link(provider)}
						loading={linking === provider.id}
						loadingLabel="Anbieter wird geöffnet"
					>
						Mit {provider.name} verknüpfen
					</Button>
				{/each}
				{#if error}<Notice kind="error">{error}</Notice>{/if}
				{#if success}<Notice kind="success">{success}</Notice>{/if}
			</div>
		</Area>
	</div>
{/if}

<ConfirmDialog
	open={unlinking !== null}
	title="Verknüpfung entfernen"
	message="Du kannst dich danach nicht mehr über {providerName(
		providers,
		unlinking?.provider ?? ''
	)} bei diesem Konto anmelden."
	confirmLabel="Entfernen"
	loading={deleting}
	onConfirm={() => void unlink()}
	onCancel={() => (unlinking = null)}
/>
