import {
	api,
	type Document,
	type DocumentFilter,
	type DocumentTagCounts,
	type FilteredDocument
} from '$lib/api';
import {
	type DocumentProcessing,
	DOCUMENT_PAGE_SIZE,
	documentFilterToParams,
	MAX_DOCUMENT_PAGE_SIZE
} from '@arcivo/api-contracts';

/**
 * The documents on the start page. They stay here while a document is open, so
 * that the list is back at once, at the same position.
 */
export class DocumentListState {
	docs = $state.raw<FilteredDocument[]>([]);
	/** Matching documents on all pages. */
	total = $state(0);
	/** Tags of all matching documents. Null while they are unknown. */
	tagCounts = $state.raw<DocumentTagCounts | null>(null);
	/** The documents of a new filter are on the way. The old ones stay until then. */
	loading = $state(true);
	loadingMore = $state(false);
	failed = $state(false);
	loadMoreFailed = $state(false);
	/** Changes when the documents of another filter are shown. */
	shownKey = $state<string | null>(null);
	/** Position of the list. Not reactive, because it changes while scrolling. */
	scrollTop = 0;

	private nextCursor = $state<string | null>(null);
	private filter: DocumentFilter = {};
	private key: string | null = null;
	private generation = 0;
	private countGeneration = 0;
	/** Previews that became ready, because an answer on the way may not know of them yet. */
	private readonly thumbnails = new Set<string>();
	/** Results of the processing that arrived since the last loading began, for the same reason. */
	private readonly results = new Map<string, DocumentProcessing>();

	get hasMore(): boolean {
		return this.nextCursor !== null;
	}

	async show(filter: DocumentFilter): Promise<void> {
		const key = documentFilterToParams(filter).toString();
		this.filter = filter;
		if (key !== this.key || this.shownKey === null) {
			this.key = key;
			this.loading = true;
		}
		await this.reload();
	}

	/**
	 * Loads at least as many documents as are shown now, so that the list does not
	 * jump, and at least a whole page, so that new documents fit into a short list.
	 */
	async reload(): Promise<void> {
		const generation = (this.generation += 1);
		const key = this.key;
		void this.countTags();
		const wanted = key === this.shownKey ? this.docs.length : 0;
		this.failed = false;
		this.loadingMore = false;
		this.loadMoreFailed = false;
		this.results.clear();
		try {
			const first = await api.getDocumentPage(this.filter, pageSize(wanted));
			let { items, nextCursor } = first;
			while (nextCursor && items.length < wanted && generation === this.generation) {
				const page = await api.getDocumentPage(this.filter, {
					cursor: nextCursor,
					...pageSize(wanted - items.length)
				});
				items = [...items, ...page.items];
				nextCursor = page.nextCursor;
			}
			// Meanwhile the filter may have changed or the user logged out.
			if (generation !== this.generation) return;
			if (key !== this.shownKey) this.scrollTop = 0;
			this.docs = this.withEvents(items);
			this.total = first.total ?? items.length;
			this.nextCursor = nextCursor;
			this.shownKey = key;
		} catch {
			if (generation === this.generation) this.failed = true;
		} finally {
			if (generation === this.generation) this.loading = false;
		}
	}

	/** The page works without the counts, so an error only hides them. */
	private async countTags(): Promise<void> {
		const generation = (this.countGeneration += 1);
		const counts = await api.getTagCounts(this.filter).catch(() => null);
		if (generation === this.countGeneration) this.tagCounts = counts;
	}

	async loadMore(): Promise<void> {
		if (!this.nextCursor || this.loading || this.loadingMore) return;
		const generation = this.generation;
		this.loadingMore = true;
		this.loadMoreFailed = false;
		try {
			const page = await api.getDocumentPage(this.filter, { cursor: this.nextCursor });
			if (generation !== this.generation) return;
			const known = new Set(this.docs.map(({ id }) => id));
			const added = page.items.filter(({ id }) => !known.has(id));
			this.docs = [...this.docs, ...this.withEvents(added)];
			this.nextCursor = page.nextCursor;
		} catch {
			if (generation === this.generation) this.loadMoreFailed = true;
		} finally {
			if (generation === this.generation) this.loadingMore = false;
		}
	}

	/** Shows a changed document. It stays even if it does not match the filter anymore. */
	update(changed: Document): void {
		this.docs = this.docs.map((doc) =>
			doc.id === changed.id ? { ...changed, matchType: doc.matchType } : doc
		);
		void this.countTags();
	}

	markThumbnailReady(id: string): void {
		this.thumbnails.add(id);
		this.docs = this.withEvents(this.docs);
	}

	/** Stays in the list even if it does not match the filter anymore. */
	markProcessed(id: string, result: DocumentProcessing): void {
		this.results.set(id, result);
		this.docs = this.withEvents(this.docs);
	}

	/** The failed steps of the document run again. */
	markProcessing(id: string): void {
		this.results.delete(id);
		this.docs = this.docs.map((doc) =>
			doc.id === id ? { ...doc, processingState: 'processing', failedSteps: [] } : doc
		);
	}

	private withEvents(docs: FilteredDocument[]): FilteredDocument[] {
		return docs.map((doc) => ({
			...doc,
			...this.results.get(doc.id),
			hasThumbnail: doc.hasThumbnail || this.thumbnails.has(doc.id)
		}));
	}

	remove(id: string): void {
		const docs = this.docs.filter((doc) => doc.id !== id);
		if (docs.length === this.docs.length) return;
		this.docs = docs;
		this.total -= 1;
		void this.countTags();
		// The next page continues after a document that still exists.
		if (this.nextCursor === id) {
			this.nextCursor = docs.at(-1)?.id ?? null;
			if (docs.length === 0) void this.reload();
		}
	}

	reset(): void {
		this.generation += 1;
		this.docs = [];
		this.total = 0;
		this.loading = true;
		this.loadingMore = false;
		this.failed = false;
		this.loadMoreFailed = false;
		this.shownKey = null;
		this.scrollTop = 0;
		this.nextCursor = null;
		this.thumbnails.clear();
		this.results.clear();
		this.countGeneration += 1;
		this.tagCounts = null;
		this.filter = {};
		this.key = null;
	}
}

function pageSize(wanted: number): { limit?: number } {
	return wanted > DOCUMENT_PAGE_SIZE ? { limit: Math.min(wanted, MAX_DOCUMENT_PAGE_SIZE) } : {};
}

export const documentList = new DocumentListState();

/** Keeps the position of the list while a document is open. */
export function rememberScroll(node: HTMLElement): () => void {
	// Runs again when another filter is shown, which starts at the top.
	void documentList.shownKey;
	node.scrollTop = documentList.scrollTop;
	const onScroll = () => (documentList.scrollTop = node.scrollTop);
	node.addEventListener('scroll', onScroll, { passive: true });
	return () => node.removeEventListener('scroll', onScroll);
}
