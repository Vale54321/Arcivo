<script lang="ts">
	interface Props {
		label: string;
		/** Explains what the switch does. Announced together with the label. */
		description?: string;
		error?: string;
		checked?: boolean;
		disabled?: boolean;
		class?: string;
	}

	const id = $props.id();

	let {
		label,
		description,
		error,
		checked = $bindable(false),
		disabled = false,
		class: className = ''
	}: Props = $props();
</script>

<div class="flex items-start justify-between gap-4 {className}">
	<div class="min-w-0">
		<span id="{id}-label" class="block text-sm font-medium text-neutral-700 dark:text-neutral-300">
			{label}
		</span>
		{#if description}
			<p id="{id}-description" class="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
				{description}
			</p>
		{/if}
		{#if error}
			<p id="{id}-error" class="mt-1.5 text-sm text-red-600 dark:text-red-400">{error}</p>
		{/if}
	</div>
	<button
		type="button"
		role="switch"
		aria-checked={checked}
		aria-labelledby="{id}-label"
		aria-describedby={[description && `${id}-description`, error && `${id}-error`]
			.filter(Boolean)
			.join(' ') || undefined}
		{disabled}
		onclick={() => (checked = !checked)}
		class="relative mt-0.5 inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:focus-visible:ring-red-400 dark:focus-visible:ring-offset-neutral-950 {checked
			? 'bg-red-600 dark:bg-red-700'
			: 'bg-neutral-300 dark:bg-neutral-700'}"
	>
		<span
			class="size-5 rounded-full bg-white shadow-sm transition-transform {checked
				? 'translate-x-5.5'
				: 'translate-x-0.5'}"
			aria-hidden="true"
		></span>
	</button>
</div>
