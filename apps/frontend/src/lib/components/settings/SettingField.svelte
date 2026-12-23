<script lang="ts">
	import {
		SETTINGS,
		type SettingKey,
		type SettingProblem,
		type SettingState
	} from '@arcivo/api-contracts';
	import { Button, Input, Switch } from '@arcivo/ui-components';
	import { SETTING_TEXTS } from '$lib/settings/setting-texts';
	import type { Draft } from '$lib/settings/setting-drafts';

	interface Props {
		settingKey: SettingKey;
		setting: SettingState;
		draft: Draft;
		problem?: SettingProblem;
		readonly: boolean;
		disabled: boolean;
		onReset: () => void;
	}

	let {
		settingKey,
		setting,
		draft = $bindable(),
		problem,
		readonly,
		disabled,
		onReset
	}: Props = $props();

	const definition = $derived(SETTINGS[settingKey]);
	const text = $derived(SETTING_TEXTS[settingKey]);
	const error = $derived(problem && (text[problem] ?? 'Dieser Wert ist nicht gültig.'));
	const isSecret = $derived(definition.type === 'secret');
	const placeholder = $derived(
		isSecret && setting.isSet ? '•••••••• (gesetzt)' : readonly ? 'Nicht gesetzt' : text.placeholder
	);
	const canUseCurrentAddress = $derived(settingKey === 'general.publicUrl' && !readonly && !draft);
</script>

<div>
	{#if definition.type === 'boolean'}
		<Switch
			bind:checked={() => draft === true, (checked) => (draft = checked)}
			label={text.label}
			description={text.description}
			{error}
			disabled={readonly || disabled}
		/>
	{:else}
		<Input
			bind:value={() => draft as string | number | undefined, (value) => (draft = value)}
			type={definition.type === 'number' ? 'number' : isSecret ? 'password' : 'text'}
			inputmode={definition.type === 'url' ? 'url' : undefined}
			passwordToggle={!readonly && Boolean(draft)}
			label={text.label}
			hint={text.description}
			{error}
			{placeholder}
			{readonly}
			{disabled}
			autocomplete={isSecret ? 'new-password' : 'off'}
			autocapitalize="off"
			spellcheck={false}
			class={readonly ? 'bg-neutral-50! dark:bg-neutral-900!' : ''}
		/>
	{/if}

	<div class="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500">
		{#if readonly}
			<code class="break-all">{definition.env}</code>
			{#if setting.source === 'default'}<span>Standardwert</span>{/if}
		{:else}
			{#if setting.source === 'environment'}
				<span>Startwert aus <code class="break-all">{definition.env}</code></span>
			{:else if setting.source === 'saved'}
				<Button
					variant="link"
					size="sm"
					onclick={onReset}
					{disabled}
					aria-label="{text.label} {isSecret ? 'entfernen' : 'zurücksetzen'}"
				>
					{isSecret ? 'Entfernen' : 'Zurücksetzen'}
				</Button>
			{/if}
			{#if canUseCurrentAddress}
				<Button
					variant="link"
					size="sm"
					onclick={() => (draft = window.location.origin)}
					{disabled}
				>
					Aktuelle Adresse übernehmen
				</Button>
			{/if}
		{/if}
	</div>
</div>
