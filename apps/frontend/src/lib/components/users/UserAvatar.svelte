<script lang="ts">
	interface Props {
		name: string;
		/** Picture at the identity provider. Without one, the initials are shown. */
		pictureUrl?: string | null;
		size?: 'sm' | 'md' | 'lg';
	}

	let { name, pictureUrl = null, size = 'sm' }: Props = $props();

	const sizes = {
		sm: 'h-7 w-7 text-xs',
		md: 'h-10 w-10 text-sm',
		lg: 'h-16 w-16 text-xl'
	};

	// The provider can be unreachable, or the picture can be gone.
	let failedUrl = $state<string | null>(null);

	const initials = $derived.by(() => {
		const words = name.trim().split(/\s+/).filter(Boolean);
		if (words.length > 1) {
			return `${words[0][0]}${words[1][0]}`.toUpperCase();
		}
		return name.trim().slice(0, 2).toUpperCase();
	});
</script>

<!-- The name is always next to it, so screen readers can skip it. -->
{#if pictureUrl && pictureUrl !== failedUrl}
	<img
		src={pictureUrl}
		alt=""
		referrerpolicy="no-referrer"
		class="shrink-0 rounded-full object-cover ring-1 ring-black/10 dark:ring-white/15 {sizes[size]}"
		onerror={() => (failedUrl = pictureUrl)}
	/>
{:else}
	<span
		class="flex shrink-0 items-center justify-center rounded-full bg-red-100 font-semibold text-red-700 dark:bg-red-950/60 dark:text-red-300 {sizes[
			size
		]}"
		aria-hidden="true"
	>
		{initials}
	</span>
{/if}
