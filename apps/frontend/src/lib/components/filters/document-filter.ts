import { browser } from '$app/environment';
import { resolve } from '$app/paths';
import { documentFilterFromParams, documentFilterToParams } from '@arcivo/api-contracts';
import type { DocumentFilter, DocumentSort, DocumentType, Folder, Tag, TagColor } from '$lib/api';
import { folderLabel } from '$lib/components/folders/folder-tree';

export const TYPE_LABELS: Record<DocumentType, string> = {
	pdf: 'PDF',
	word: 'Word',
	spreadsheet: 'Tabelle',
	presentation: 'Präsentation',
	text: 'Text',
	web: 'Webseite'
};

export const SORT_LABELS: Record<DocumentSort, string> = {
	'date-desc': 'Neueste zuerst',
	'date-asc': 'Älteste zuerst',
	'uploaded-desc': 'Zuletzt hochgeladen',
	'uploaded-asc': 'Zuerst hochgeladen',
	'title-asc': 'Name A–Z',
	'title-desc': 'Name Z–A',
	'size-desc': 'Größte zuerst',
	'size-asc': 'Kleinste zuerst'
};

export const STATE_LABELS: Record<NonNullable<DocumentFilter['state']>, string> = {
	ready: 'Fertig',
	processing: 'In Verarbeitung',
	failed: 'Fehlgeschlagen'
};

/** The build renders the pages in advance, when there are no parameters yet. */
export function filterFromUrl(url: URL): DocumentFilter {
	return browser ? documentFilterFromParams(url.searchParams) : {};
}

/** Link to the documents that match the filter. */
export function documentsHref(filter: DocumentFilter): string {
	const params = documentFilterToParams(filter).toString();
	return resolve('/documents/') + (params ? `?${params}` : '');
}

export function isSameFilter(left: DocumentFilter, right: DocumentFilter): boolean {
	return documentFilterToParams(left).toString() === documentFilterToParams(right).toString();
}

/** The folder or the pile that a filter looks into. It is the page around the filter. */
export function placeOf({ folder, unfiled }: DocumentFilter): DocumentFilter {
	return { folder, unfiled };
}

/** The conditions that apply within the place. */
export function withoutPlace(filter: DocumentFilter): DocumentFilter {
	return { ...filter, folder: undefined, subfolders: undefined, unfiled: undefined };
}

/** Who looks for something in a folder also wants to find it in the folders below. */
export function searchedInSubfolders(filter: DocumentFilter): DocumentFilter {
	const searching = describeFilter(withoutPlace(filter), []).length > 0;
	return { ...filter, subfolders: filter.folder && searching ? true : undefined };
}

/** Adds the value to a list of the filter or takes it out. Empty lists are removed. */
export function toggled<T>(values: T[] | undefined, value: T): T[] | undefined {
	const next = values?.includes(value)
		? values.filter((entry) => entry !== value)
		: [...(values ?? []), value];
	return next.length > 0 ? next : undefined;
}

export interface DateRange {
	from?: string;
	to?: string;
}

const MEGABYTE = 1_048_576;

export function toMegabytes(bytes: number | undefined): string {
	return bytes === undefined ? '' : String(Number((bytes / MEGABYTE).toFixed(3)));
}

/** Undefined for text that is not a size. */
export function fromMegabytes(value: string): number | undefined {
	const megabytes = Number(value.trim().replace(',', '.'));
	if (value.trim() === '' || !Number.isFinite(megabytes) || megabytes < 0) return undefined;
	return Math.min(Math.round(megabytes * MEGABYTE), Number.MAX_SAFE_INTEGER);
}

function isoDate(year: number, month: number, day: number): string {
	return [
		String(year).padStart(4, '0'),
		String(month).padStart(2, '0'),
		String(day).padStart(2, '0')
	].join('-');
}

export function yearRange(year: number): DateRange {
	return { from: isoDate(year, 1, 1), to: isoDate(year, 12, 31) };
}

/** `month` starts at 1. */
export function monthRange(year: number, month: number): DateRange {
	return {
		from: isoDate(year, month, 1),
		to: isoDate(year, month, new Date(Date.UTC(year, month, 0)).getUTCDate())
	};
}

/** Ranges that people often need, with names that stay correct in a saved search. */
export function dateRangePresets(today = new Date()): DateRange[] {
	const year = today.getFullYear();
	return [monthRange(year, today.getMonth() + 1), yearRange(year), yearRange(year - 1)];
}

const same = (left: DateRange, right: DateRange) =>
	left.from === right.from && left.to === right.to;

export function formatDateRange({ from, to }: DateRange): string {
	const format = (date: string, options?: Intl.DateTimeFormatOptions) =>
		new Date(`${date}T00:00`).toLocaleDateString('de-DE', options);

	if (from && to) {
		const [year, month] = from.split('-').map(Number);
		if (from === to) return format(from);
		if (same({ from, to }, yearRange(year))) return String(year);
		if (same({ from, to }, monthRange(year, month))) {
			return format(from, { month: 'long', year: 'numeric' });
		}
		return `${format(from)} – ${format(to)}`;
	}
	return from ? `ab ${format(from)}` : to ? `bis ${format(to)}` : '';
}

function formatSizeRange({ minSize, maxSize }: DocumentFilter): string {
	const format = (bytes: number) => toMegabytes(bytes).replace('.', ',');
	if (minSize !== undefined && maxSize !== undefined) {
		return `${format(minSize)} – ${format(maxSize)} MB`;
	}
	return minSize !== undefined ? `ab ${format(minSize)} MB` : `bis ${format(maxSize ?? 0)} MB`;
}

export interface FilterPart {
	id: string;
	label: string;
	color?: TagColor;
	/** The filter without this part. */
	without: DocumentFilter;
}

/** The conditions of a filter in words. The order of the documents is not one of them. */
export function describeFilter(
	filter: DocumentFilter,
	tags: Tag[],
	folders: Folder[] = []
): FilterPart[] {
	const parts: FilterPart[] = [];
	const add = (
		id: string,
		label: string,
		changes: Partial<Record<keyof DocumentFilter, unknown>>,
		color?: TagColor
	) => parts.push({ id, label, color, without: { ...filter, ...changes } as DocumentFilter });
	const tagName = (id: string) => tags.find((tag) => tag.id === id)?.name ?? 'Unbekannter Tag';

	if (filter.folder) {
		add('folder', `Ordner: ${folderLabel(folders, filter.folder)}`, {
			folder: undefined,
			subfolders: undefined
		});
	}
	if (filter.unfiled) add('unfiled', 'Nicht einsortiert', { unfiled: undefined });
	if (filter.q) add('q', `„${filter.q}“`, { q: undefined });
	if (filter.tags && filter.tags.length > 1 && filter.tagMode === 'any') {
		add('tags', filter.tags.map(tagName).join(' oder '), { tags: undefined, tagMode: undefined });
	} else {
		for (const id of filter.tags ?? []) {
			add(
				`tag-${id}`,
				tagName(id),
				{ tags: toggled(filter.tags, id) },
				tags.find((tag) => tag.id === id)?.color
			);
		}
	}
	if (filter.untagged) add('untagged', 'Ohne Tags', { untagged: undefined });
	for (const type of filter.types ?? []) {
		add(`type-${type}`, TYPE_LABELS[type], { types: toggled(filter.types, type) });
	}
	for (const extension of filter.extensions ?? []) {
		add(`extension-${extension}`, extension, {
			extensions: toggled(filter.extensions, extension)
		});
	}
	const date = formatDateRange({ from: filter.dateFrom, to: filter.dateTo });
	if (date) add('date', `Datum: ${date}`, { dateFrom: undefined, dateTo: undefined });
	const uploaded = formatDateRange({ from: filter.uploadedFrom, to: filter.uploadedTo });
	if (uploaded) {
		add('uploaded', `Hochgeladen: ${uploaded}`, {
			uploadedFrom: undefined,
			uploadedTo: undefined
		});
	}
	if (filter.minSize !== undefined || filter.maxSize !== undefined) {
		add('size', `Größe: ${formatSizeRange(filter)}`, { minSize: undefined, maxSize: undefined });
	}
	if (filter.state) add('state', STATE_LABELS[filter.state], { state: undefined });
	return parts;
}
