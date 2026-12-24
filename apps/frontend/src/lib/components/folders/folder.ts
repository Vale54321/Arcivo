import type { DocumentFilter, SavedSearch, Tag, TagColor } from '$lib/api';
import { isSameFilter, yearRange } from '$lib/components/filters/document-filter';

/**
 * A folder is a saved search. It stores no documents, but shows everything that
 * matches its filter, so a document can be in several folders at once.
 */
export type Folder = SavedSearch;

export function folderColor({ filter }: Folder, tags: Tag[]): TagColor {
	return tags.find(({ id }) => id === filter.tags?.[0])?.color ?? 'gray';
}

/** The year if the dates of the filter are exactly one year. */
export function selectedYear({ dateFrom, dateTo }: DocumentFilter): number | undefined {
	if (!dateFrom || !dateTo) return undefined;
	const year = Number(dateFrom.slice(0, 4));
	const range = yearRange(year);
	return range.from === dateFrom && range.to === dateTo ? year : undefined;
}

export function withYear(filter: DocumentFilter, year: number | undefined): DocumentFilter {
	const { from, to } = year === undefined ? {} : yearRange(year);
	return { ...filter, dateFrom: from, dateTo: to };
}

const isEmpty = (filter: DocumentFilter) => isSameFilter(filter, {});

/**
 * The folder that the documents page shows with this filter. Another order and
 * one of its years are still the same folder.
 */
export function findOpenFolder(filter: DocumentFilter, folders: Folder[]): Folder | undefined {
	const exact = folders.find((folder) => isSameFilter(folder.filter, filter));
	if (exact) return exact;

	const find = (conditions: DocumentFilter) =>
		isEmpty(conditions)
			? undefined
			: folders.find((folder) => isSameFilter({ ...folder.filter, sort: undefined }, conditions));
	const conditions = { ...filter, sort: undefined };
	const found = find(conditions);
	if (found || selectedYear(filter) === undefined) return found;
	return find(withYear(conditions, undefined));
}

/** The tag of a folder that shows exactly the documents with this tag. */
export function onlyTag({ filter }: Folder): string | undefined {
	const [tag, ...others] = filter.tags ?? [];
	if (!tag || others.length > 0) return undefined;
	const conditions = { ...filter, sort: undefined, tagMode: undefined };
	return isSameFilter(conditions, { tags: [tag] }) ? tag : undefined;
}
