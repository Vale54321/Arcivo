import type { Tag, TagColor } from '$lib/api';

interface ColorStyle {
	label: string;
	chip: string;
	dot: string;
}

// Written out, because Tailwind only finds complete class names.
export const TAG_COLOR_STYLES: Record<TagColor, ColorStyle> = {
	red: {
		label: 'Rot',
		chip: 'bg-red-100 text-red-800 dark:bg-red-950/70 dark:text-red-300',
		dot: 'bg-red-500'
	},
	orange: {
		label: 'Orange',
		chip: 'bg-orange-100 text-orange-800 dark:bg-orange-950/70 dark:text-orange-300',
		dot: 'bg-orange-500'
	},
	amber: {
		label: 'Gelb',
		chip: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
		dot: 'bg-amber-400'
	},
	green: {
		label: 'Grün',
		chip: 'bg-green-100 text-green-800 dark:bg-green-950/70 dark:text-green-300',
		dot: 'bg-green-500'
	},
	teal: {
		label: 'Türkis',
		chip: 'bg-teal-100 text-teal-800 dark:bg-teal-950/70 dark:text-teal-300',
		dot: 'bg-teal-500'
	},
	blue: {
		label: 'Blau',
		chip: 'bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300',
		dot: 'bg-blue-500'
	},
	violet: {
		label: 'Violett',
		chip: 'bg-violet-100 text-violet-800 dark:bg-violet-950/70 dark:text-violet-300',
		dot: 'bg-violet-500'
	},
	pink: {
		label: 'Pink',
		chip: 'bg-pink-100 text-pink-800 dark:bg-pink-950/70 dark:text-pink-300',
		dot: 'bg-pink-500'
	},
	gray: {
		label: 'Grau',
		chip: 'bg-neutral-200 text-neutral-700 dark:bg-neutral-700/60 dark:text-neutral-200',
		dot: 'bg-neutral-400'
	}
};

/** Order in which new tags get their color. Starts with colors that are easy to tell apart. */
const SUGGESTION_ORDER: TagColor[] = [
	'blue',
	'green',
	'amber',
	'violet',
	'teal',
	'pink',
	'orange',
	'red'
];

/** The least used color, so that new tags stand out from the existing ones. */
export function suggestTagColor(tags: Pick<Tag, 'color'>[]): TagColor {
	const uses = (color: TagColor) => tags.filter((tag) => tag.color === color).length;
	return SUGGESTION_ORDER.reduce((best, color) => (uses(color) < uses(best) ? color : best));
}
