<script lang="ts">
	import { Input } from '@arcivo/ui-components';
	import { dateRangePresets, formatDateRange, type DateRange } from './document-filter';
	import ToggleChip from './ToggleChip.svelte';

	let {
		label,
		range,
		onChange
	}: {
		label: string;
		range: DateRange;
		onChange: (range: DateRange) => void;
	} = $props();

	const uid = $props.id();
	const presets = dateRangePresets();
	let reversed = $derived(Boolean(range.from && range.to && range.from > range.to));

	const isActive = (preset: DateRange) => preset.from === range.from && preset.to === range.to;
</script>

<fieldset>
	<legend class="mb-2 text-sm font-semibold text-neutral-900 dark:text-neutral-100">{label}</legend>
	<div class="mb-3 flex flex-wrap gap-2">
		{#each presets as preset (preset.from + '/' + preset.to)}
			<ToggleChip
				pressed={isActive(preset)}
				onToggle={() => onChange(isActive(preset) ? {} : preset)}
			>
				{formatDateRange(preset)}
			</ToggleChip>
		{/each}
	</div>
	<div class="grid grid-cols-2 gap-3">
		<Input
			id="{uid}-from"
			label="Von"
			type="date"
			value={range.from ?? ''}
			max="9999-12-31"
			onchange={(event) => onChange({ ...range, from: event.currentTarget.value || undefined })}
			aria-label="{label} von"
		/>
		<Input
			id="{uid}-to"
			label="Bis"
			type="date"
			value={range.to ?? ''}
			max="9999-12-31"
			onchange={(event) => onChange({ ...range, to: event.currentTarget.value || undefined })}
			aria-label="{label} bis"
		/>
	</div>
	{#if reversed}
		<p role="alert" class="mt-2 text-sm text-red-600 dark:text-red-400">
			„Bis“ liegt vor „Von“. So passt kein Dokument.
		</p>
	{/if}
</fieldset>
