import type { Tag } from '$lib/api';

const MONTHS = [
	'januar',
	'februar',
	'märz',
	'april',
	'mai',
	'juni',
	'juli',
	'august',
	'september',
	'oktober',
	'november',
	'dezember'
];
const DATE = new RegExp(
	[
		String.raw`(?<!\d)(?<day>\d{1,2})\.\s?(?:(?<month>\d{1,2})\.|(?<name>${MONTHS.join('|')}))\s?(?<year>\d{4})(?!\d)`,
		String.raw`(?<!\d)(?<isoYear>\d{4})-(?<isoMonth>\d{2})-(?<isoDay>\d{2})(?!\d)`
	].join('|'),
	'giu'
);

/** The first dates in the text, which are usually those in the letterhead. */
export function suggestDates(text: string, limit = 3): string[] {
	const dates = new Set<string>();
	for (const { groups = {} } of text.matchAll(DATE)) {
		const month = groups.name
			? MONTHS.indexOf(groups.name.toLowerCase()) + 1
			: Number(groups.month ?? groups.isoMonth);
		const date = toIsoDate(
			Number(groups.year ?? groups.isoYear),
			month,
			Number(groups.day ?? groups.isoDay)
		);
		if (date) dates.add(date);
		if (dates.size === limit) break;
	}
	return [...dates];
}

function toIsoDate(year: number, month: number, day: number): string | null {
	if (year < 1900 || year > 2100) return null;
	const date = new Date(Date.UTC(year, month - 1, day));
	// Rejects days that do not exist, such as February 30.
	if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
	return date.toISOString().slice(0, 10);
}

/** Tags whose name appears as a whole word in the text. */
export function suggestTags(text: string, tags: Tag[], limit = 5): Tag[] {
	return tags
		.filter(({ name }) => {
			if (name.length < 3) return false;
			const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
			return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'iu').test(text);
		})
		.slice(0, limit);
}
