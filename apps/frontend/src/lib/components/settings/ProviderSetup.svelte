<script lang="ts">
	import { SETTINGS, type SettingChanges } from '@arcivo/api-contracts';
	import { Button } from '@arcivo/ui-components';
	import { Check, Copy } from '@lucide/svelte';
	import { api, type ServerSettings } from '$lib/api';
	import Notice from '$lib/components/Notice.svelte';

	interface Props {
		provider: string;
		current: ServerSettings;
		changes: SettingChanges;
	}

	let { provider, current, changes }: Props = $props();

	let testing = $state(false);
	let result = $state<{ ok: boolean; message: string | null } | null>(null);
	let copied = $state(false);

	const publicUrl = $derived(current.settings['general.publicUrl'].value || window.location.origin);
	const callbackUrl = $derived(`${publicUrl}/api/v1/auth/providers/${provider}/callback`);

	// Pocket ID and others refuse to send people back to such an address.
	const insecure = $derived.by(() => {
		const { protocol, hostname } = new URL(String(publicUrl));
		return protocol === 'http:' && !/^(.+\.)?localhost$/.test(hostname);
	});

	// The result is about other values as soon as something was changed.
	$effect(() => {
		void JSON.stringify(changes);
		result = null;
	});

	async function test() {
		result = null;
		testing = true;
		// Unfinished input is left out, so that the rest can be tested.
		const valid = Object.fromEntries(
			Object.entries(changes).filter(
				([key, value]) => SETTINGS[key as keyof typeof SETTINGS].schema.safeParse(value).success
			)
		);
		try {
			result = await api.testProvider(provider, valid);
		} catch {
			result = { ok: false, message: null };
		} finally {
			testing = false;
		}
	}

	async function copy() {
		try {
			await navigator.clipboard.writeText(callbackUrl);
			copied = true;
			window.setTimeout(() => (copied = false), 2000);
		} catch {
			// Only works with https. The address can still be selected by hand.
		}
	}
</script>

<div class="rounded-lg border border-neutral-200 p-4 dark:border-neutral-800">
	<h3 class="text-sm font-medium text-neutral-700 dark:text-neutral-300">Callback-URL</h3>
	<p class="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
		Trage diese Adresse beim Anbieter für den Client ein.
	</p>
	<div class="mt-2 flex items-center gap-2">
		<code
			class="min-w-0 flex-1 rounded-md bg-neutral-100 px-2 py-1.5 text-xs break-all text-neutral-800 dark:bg-neutral-800 dark:text-neutral-200"
			>{callbackUrl}</code
		>
		<Button
			variant="ghost"
			iconOnly
			onclick={() => void copy()}
			aria-label={copied ? 'Kopiert' : 'Callback-URL kopieren'}
		>
			{#if copied}<Check size={16} />{:else}<Copy size={16} />{/if}
		</Button>
	</div>
	{#if insecure}
		<p class="mt-2 text-sm text-amber-700 dark:text-amber-400">
			Diese Adresse beginnt mit http://. Viele Anbieter, auch Pocket ID, erlauben nur https://.
		</p>
	{/if}

	<Button
		class="mt-4"
		variant="outline"
		onclick={() => void test()}
		loading={testing}
		loadingLabel="Verbindung wird getestet"
	>
		Verbindung testen
	</Button>
	{#if result?.ok}
		<Notice kind="success" class="mt-3">
			Der Anbieter ist erreichbar. Client-ID und Secret prüft er erst bei der ersten Anmeldung.
		</Notice>
	{:else if result}
		<Notice kind="error" class="mt-3">
			Der Anbieter konnte nicht erreicht werden.
			{#if result.message}<span class="mt-1 block text-xs break-words">{result.message}</span>{/if}
		</Notice>
	{/if}
</div>
