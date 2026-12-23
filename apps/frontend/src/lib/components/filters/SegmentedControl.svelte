<script lang="ts" generics="T extends string">
	let {
		label,
		options,
		value,
		onChange
	}: {
		label: string;
		options: { value: T; label: string }[];
		value: T;
		onChange: (value: T) => void;
	} = $props();

	const name = $props.id();
</script>

<div
	role="radiogroup"
	aria-label={label}
	class="flex rounded-lg bg-neutral-100 p-1 dark:bg-neutral-800"
>
	{#each options as option (option.value)}
		<label
			class="relative flex min-h-8 flex-1 cursor-pointer items-center justify-center rounded-md px-2 text-center text-sm transition-colors has-focus-visible:ring-2 has-focus-visible:ring-red-500 {option.value ===
			value
				? 'bg-white font-medium text-neutral-900 shadow-sm dark:bg-neutral-600 dark:text-neutral-50'
				: 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'}"
		>
			<input
				type="radio"
				{name}
				value={option.value}
				checked={option.value === value}
				onchange={() => onChange(option.value)}
				class="absolute inset-0 cursor-pointer opacity-0"
			/>
			{option.label}
		</label>
	{/each}
</div>
