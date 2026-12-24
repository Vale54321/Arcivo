import { documentSummaryResponseSchema } from '@arcivo/api-contracts';
import type { Document } from '$lib/api';

const RECENT_KEY = 'arcivo:recent';
const RECENT_MAX = 5;

export function loadRecentDocuments(): Document[] {
	try {
		const entries: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
		if (!Array.isArray(entries)) return [];
		return entries.flatMap((entry: object) => {
			// Entries from older versions have no metadata yet.
			const parsed = documentSummaryResponseSchema.safeParse({
				title: null,
				documentDate: null,
				tags: [],
				folderId: null,
				...entry
			});
			return parsed.success ? [parsed.data] : [];
		});
	} catch {
		return [];
	}
}

export function addRecentDocument(doc: Document): void {
	save([doc, ...loadRecentDocuments().filter(({ id }) => id !== doc.id)]);
}

/** Shows new metadata of a document that is already in the list. */
export function updateRecentDocument(doc: Document): void {
	const documents = loadRecentDocuments();
	if (!documents.some(({ id }) => id === doc.id)) return;
	save(documents.map((entry) => (entry.id === doc.id ? doc : entry)));
}

function save(documents: Document[]): void {
	try {
		const summaries = documents
			.slice(0, RECENT_MAX)
			.map((doc) => documentSummaryResponseSchema.parse(doc));
		localStorage.setItem(RECENT_KEY, JSON.stringify(summaries));
	} catch {
		// The list is only a convenience, and storage can be full or unavailable.
	}
}
