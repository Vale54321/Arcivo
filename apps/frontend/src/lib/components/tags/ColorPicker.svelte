<script lang="ts">
	import type { TagColor } from '$lib/api';
	import { TAG_COLOR_STYLES } from './tag-colors';

	let { color = $bindable() }: { color: TagColor } = $props();

	const uid = $props.id();
	const colors = Object.entries(TAG_COLOR_STYLES) as [
		TagColor,
		(typeof TAG_COLOR_STYLES)[TagColor]
	][];
</script>

<fieldset>
	<legend class="mb-2 text-sm font-medium text-neutral-700 dark:text-neutral-300">Farbe</legend>
	<div class="flex flex-wrap gap-2">
		{#each colors as [value, style] (value)}
			<label class="relative cursor-pointer" title={style.label}>
				<input
					type="radio"
					name="{uid}-color"
					{value}
					bind:group={color}
					aria-label={style.label}
					class="peer absolute inset-0 cursor-pointer opacity-0"
				/>
				<span
					class="block size-8 rounded-full ring-offset-2 ring-offset-white peer-checked:ring-2 peer-checked:ring-neutral-900 peer-focus-visible:ring-2 peer-focus-visible:ring-red-500 dark:ring-offset-neutral-900 dark:peer-checked:ring-neutral-100 {style.dot}"
				></span>
			</label>
		{/each}
	</div>
</fieldset>
