<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import Notice from '$lib/components/Notice.svelte';
	import { KeyRound } from '@lucide/svelte';
	import { ArcivoLogo, Button, Input, Modal } from '@arcivo/ui-components';
	import { ApiError, api, type LoginOptions } from '$lib/api';
	import { getAccessToken, setAccessToken } from '$lib/auth';
	import { takeRedirectResult } from '$lib/auth/redirect-errors';

	let email = $state('');
	let password = $state('');
	let error = $state('');
	let submitting = $state(false);

	let options = $state<LoginOptions>({ passwordLoginEnabled: true, redirectProviders: [] });
	let passwordFormRequested = $state(false);
	let openingProvider = $state<string | null>(null);

	const showPasswordForm = $derived(
		options.passwordLoginEnabled || options.redirectProviders.length === 0 || passwordFormRequested
	);

	onMount(() => {
		if (getAccessToken()) {
			void goto(resolve('/'), { replaceState: true });
			return;
		}
		error = takeRedirectResult().error ?? '';
		// Without an answer, the password form still works.
		void api
			.getLoginOptions()
			.then((result) => (options = result))
			.catch(() => undefined);

		// The browser can show the page as it was when the user comes back.
		const reset = () => (openingProvider = null);
		window.addEventListener('pageshow', reset);
		return () => window.removeEventListener('pageshow', reset);
	});

	function openProvider(id: string) {
		openingProvider = id;
		window.location.assign(api.providerLoginUrl(id));
	}

	async function submit() {
		if (submitting) return;
		error = '';
		submitting = true;

		try {
			const response = await api.login(email.trim(), password);
			setAccessToken(response.accessToken);
			await goto(resolve('/'), { replaceState: true });
		} catch (cause) {
			error =
				cause instanceof ApiError
					? cause.status === 401
						? 'E-Mail-Adresse oder Passwort ist falsch.'
						: cause.status === 403
							? 'Die Anmeldung mit Passwort ist ausgeschaltet. Bitte nutze den anderen Weg.'
							: cause.status === 429
								? rateLimitMessage(cause.payload)
								: cause.message
					: 'Die Anmeldung ist derzeit nicht verfügbar.';
		} finally {
			submitting = false;
		}
	}

	function rateLimitMessage(payload: unknown): string {
		const seconds = (payload as { retryAfterSeconds?: unknown } | undefined)?.retryAfterSeconds;
		if (typeof seconds !== 'number') {
			return 'Zu viele Anmeldeversuche. Bitte versuche es später erneut.';
		}
		const minutes = Math.ceil(seconds / 60);
		return `Zu viele Anmeldeversuche. Bitte versuche es in ${minutes} ${minutes === 1 ? 'Minute' : 'Minuten'} erneut.`;
	}

	function keepLoginOpen(): void {}
</script>

<svelte:head>
	<title>Anmelden · Arcivo</title>
</svelte:head>

<div class="min-h-screen bg-neutral-50 dark:bg-neutral-950" aria-hidden="true"></div>

<Modal
	open={true}
	onClose={keepLoginOpen}
	title="Anmelden"
	ariaLabel="Bei Arcivo anmelden"
	size="sm"
	dismissOnEscape={false}
	dismissOnBackdrop={false}
>
	{#snippet header()}
		<div class="flex w-full flex-col items-center gap-4 text-center">
			<ArcivoLogo size="lg" />
			<div>
				<h1 class="text-xl font-semibold text-neutral-900 dark:text-neutral-100">
					Willkommen zurück
				</h1>
				<p class="mt-1 text-sm text-neutral-500 dark:text-neutral-400">Melde dich bei Arcivo an.</p>
			</div>
		</div>
	{/snippet}

	<div class="space-y-4">
		{#if error}
			<Notice kind="error">{error}</Notice>
		{/if}

		{#each options.redirectProviders as provider (provider.id)}
			<Button
				variant={showPasswordForm ? 'outline' : 'primary'}
				size="lg"
				fullWidth
				onclick={() => openProvider(provider.id)}
				loading={openingProvider === provider.id}
				loadingLabel="Anbieter wird geöffnet"
			>
				{#snippet leading()}<KeyRound size={16} />{/snippet}
				<span class="truncate">Mit {provider.name} anmelden</span>
			</Button>
		{/each}

		{#if options.redirectProviders.length > 0 && showPasswordForm}
			<div class="flex items-center gap-3 text-xs text-neutral-400" role="separator">
				<span class="h-px flex-1 bg-neutral-200 dark:bg-neutral-800"></span>
				oder
				<span class="h-px flex-1 bg-neutral-200 dark:bg-neutral-800"></span>
			</div>
		{/if}

		{#if showPasswordForm}
			<form
				onsubmit={(event) => {
					event.preventDefault();
					void submit();
				}}
				class="space-y-4"
			>
				<Input
					bind:value={email}
					label="E-Mail-Adresse"
					type="email"
					autocomplete="email"
					required
					maxlength={320}
					placeholder="name@example.com"
				/>

				<Input
					bind:value={password}
					label="Passwort"
					type="password"
					autocomplete="current-password"
					required
					minlength={8}
					maxlength={128}
				/>

				<Button
					type="submit"
					variant="primary"
					size="lg"
					fullWidth
					loading={submitting}
					loadingLabel="Anmeldung wird verarbeitet"
				>
					Anmelden
				</Button>
			</form>
		{:else}
			<div class="text-center">
				<Button variant="link" size="sm" onclick={() => (passwordFormRequested = true)}>
					Als Administrator mit Passwort anmelden
				</Button>
			</div>
		{/if}
	</div>
</Modal>
