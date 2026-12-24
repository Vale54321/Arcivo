import type { TagColor } from '$lib/api';

// Written out, because Tailwind only finds complete class names.
export const FOLDER_COLOR_STYLES: Record<TagColor, { cover: string; icon: string }> = {
	red: { cover: 'bg-red-600 dark:bg-red-700', icon: 'text-red-600 dark:text-red-400' },
	orange: {
		cover: 'bg-orange-500 dark:bg-orange-600',
		icon: 'text-orange-600 dark:text-orange-400'
	},
	amber: { cover: 'bg-amber-400 dark:bg-amber-500', icon: 'text-amber-500 dark:text-amber-400' },
	green: { cover: 'bg-green-600 dark:bg-green-700', icon: 'text-green-600 dark:text-green-400' },
	teal: { cover: 'bg-teal-500 dark:bg-teal-600', icon: 'text-teal-600 dark:text-teal-400' },
	blue: { cover: 'bg-blue-600 dark:bg-blue-700', icon: 'text-blue-600 dark:text-blue-400' },
	violet: {
		cover: 'bg-violet-600 dark:bg-violet-700',
		icon: 'text-violet-600 dark:text-violet-400'
	},
	pink: { cover: 'bg-pink-500 dark:bg-pink-600', icon: 'text-pink-600 dark:text-pink-400' },
	gray: {
		cover: 'bg-neutral-500 dark:bg-neutral-600',
		icon: 'text-neutral-500 dark:text-neutral-400'
	}
};
