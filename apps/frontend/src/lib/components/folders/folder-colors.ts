import type { TagColor } from '$lib/api';

interface FolderStyle {
	back: string;
	front: string;
	icon: string;
}

// Written out, because Tailwind only finds complete class names.
export const FOLDER_STYLES: Record<TagColor, FolderStyle> = {
	red: {
		back: 'bg-red-300 dark:bg-red-900',
		front: 'bg-red-200 text-red-950 dark:bg-red-950 dark:text-red-100',
		icon: 'text-red-500'
	},
	orange: {
		back: 'bg-orange-300 dark:bg-orange-900',
		front: 'bg-orange-200 text-orange-950 dark:bg-orange-950 dark:text-orange-100',
		icon: 'text-orange-500'
	},
	amber: {
		back: 'bg-amber-300 dark:bg-amber-900',
		front: 'bg-amber-200 text-amber-950 dark:bg-amber-950 dark:text-amber-100',
		icon: 'text-amber-500'
	},
	green: {
		back: 'bg-green-300 dark:bg-green-900',
		front: 'bg-green-200 text-green-950 dark:bg-green-950 dark:text-green-100',
		icon: 'text-green-500'
	},
	teal: {
		back: 'bg-teal-300 dark:bg-teal-900',
		front: 'bg-teal-200 text-teal-950 dark:bg-teal-950 dark:text-teal-100',
		icon: 'text-teal-500'
	},
	blue: {
		back: 'bg-blue-300 dark:bg-blue-900',
		front: 'bg-blue-200 text-blue-950 dark:bg-blue-950 dark:text-blue-100',
		icon: 'text-blue-500'
	},
	violet: {
		back: 'bg-violet-300 dark:bg-violet-900',
		front: 'bg-violet-200 text-violet-950 dark:bg-violet-950 dark:text-violet-100',
		icon: 'text-violet-500'
	},
	pink: {
		back: 'bg-pink-300 dark:bg-pink-900',
		front: 'bg-pink-200 text-pink-950 dark:bg-pink-950 dark:text-pink-100',
		icon: 'text-pink-500'
	},
	gray: {
		back: 'bg-neutral-300 dark:bg-neutral-700',
		front: 'bg-neutral-200 text-neutral-900 dark:bg-neutral-800 dark:text-neutral-100',
		icon: 'text-neutral-400'
	}
};
