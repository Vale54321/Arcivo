<script lang="ts">
	import type { SettingChanges, SettingKey, SettingSection } from '@arcivo/api-contracts';
	import { Area, Button } from '@arcivo/ui-components';
	import type { Snippet } from 'svelte';
	import { ApiError, api, type ServerSettings } from '$lib/api';
	import Notice from '$lib/components/Notice.svelte';
	import {
		findChanges,
		findInvalid,
		readProblems,
		settingsInSection,
		toDraft,
		toDrafts,
		type Draft,
		type Problems
	} from '$lib/settings/setting-drafts';
	import { SECTION_TEXTS, SETTING_TEXTS } from '$lib/settings/setting-texts';
	import SettingField from './SettingField.svelte';

	interface Props {
		section: SettingSection;
		current: ServerSettings;
		onChange: (settings: ServerSettings) => void;
		/** Additional content above the save button. Receives the unsaved changes. */
		extra?: Snippet<[SettingChanges]>;
	}

	let { section, current, onChange, extra }: Props = $props();

	// The section never changes while the component exists.
	// svelte-ignore state_referenced_locally
	const keys = settingsInSection(section);
	// svelte-ignore state_referenced_locally
	let drafts = $state(toDrafts(keys, current.settings));
	let problems = $state<Problems>({});
	let error = $state('');
	let saved = $state(false);
	let saving = $state(false);

	/** The group has no effect while the provider does not decide about the role. */
	const visibleKeys = $derived(
		keys.filter(
			(key) =>
				key !== 'auth.oidc.adminGroup' ||
				current.uiConfigDisabled ||
				drafts['auth.oidc.syncAdmins'] === true
		)
	);
	const changes = $derived(findChanges(drafts, current.settings));
	const hasChanges = $derived(Object.keys(changes).length > 0);
	/** Problems with settings that are in another section. */
	const otherProblems = $derived(
		(Object.keys(problems) as SettingKey[]).filter((key) => !keys.includes(key))
	);

	function edit(key: SettingKey, draft: Draft) {
		drafts[key] = draft;
		// The message was about the previous input.
		delete problems[key];
		error = '';
		saved = false;
	}

	async function apply(update: SettingChanges, keysToReload: SettingKey[]) {
		error = '';
		saved = false;
		problems = {};
		saving = true;
		try {
			const result = await api.updateSettings(update);
			onChange(result);
			for (const key of keysToReload) drafts[key] = toDraft(result.settings[key]);
			saved = true;
		} catch (cause) {
			const rejected = cause instanceof ApiError ? readProblems(cause.payload) : null;
			problems = rejected ?? {};
			error = rejected
				? 'Nichts wurde gespeichert. Bitte prüfe die markierten Angaben.'
				: 'Die Einstellungen konnten nicht gespeichert werden.';
		} finally {
			saving = false;
		}
	}

	async function save() {
		if (saving || !hasChanges) return;
		const invalid = findInvalid(changes);
		if (Object.keys(invalid).length > 0) {
			saved = false;
			problems = invalid;
			error = 'Nichts wurde gespeichert. Bitte prüfe die markierten Angaben.';
			return;
		}
		await apply(changes, keys);
	}
</script>

<Area title={SECTION_TEXTS[section].title} description={SECTION_TEXTS[section].description}>
	<form
		novalidate
		aria-label={SECTION_TEXTS[section].title}
		onsubmit={(event) => {
			event.preventDefault();
			void save();
		}}
	>
		<div class="space-y-6">
			{#each visibleKeys as key (key)}
				<SettingField
					settingKey={key}
					setting={current.settings[key]}
					bind:draft={() => drafts[key], (draft) => edit(key, draft)}
					problem={problems[key]}
					readonly={current.uiConfigDisabled}
					disabled={saving}
					onReset={() => void apply({ [key]: null }, [key])}
				/>
			{/each}
			{@render extra?.(changes)}
		</div>

		{#if error}
			<Notice kind="error" class="mt-5">
				{error}
				{#each otherProblems as key (key)}
					<span class="block">
						„{SETTING_TEXTS[key].label}“: {SETTING_TEXTS[key][problems[key] ?? 'invalid']}
					</span>
				{/each}
			</Notice>
		{:else if saved && !hasChanges}
			<Notice kind="success" class="mt-5">Gespeichert. Die Änderungen gelten sofort.</Notice>
		{/if}

		{#if !current.uiConfigDisabled}
			<div class="mt-6 flex justify-end border-t border-neutral-200 pt-5 dark:border-neutral-800">
				<Button
					type="submit"
					variant="primary"
					disabled={!hasChanges}
					loading={saving}
					loadingLabel="Einstellungen werden gespeichert"
				>
					Speichern
				</Button>
			</div>
		{/if}
	</form>
</Area>
