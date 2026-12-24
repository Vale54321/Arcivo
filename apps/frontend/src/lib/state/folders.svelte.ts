import { acceptsDocuments } from '@arcivo/api-contracts';
import { api, ApiError, type Document, type FolderContent } from '$lib/api';
import { displayTitle } from '$lib/components/documents/document-formatters';
import type { Folder } from '$lib/components/folders/folder';
import { documentList } from './document-list.svelte';
import { savedSearches } from './saved-searches.svelte';

const NOTICE_MS = 8000;

export interface FolderNotice {
	text: string;
	failed?: boolean;
	undo?: () => Promise<void>;
}

/** Why a document could not be put into a folder, in words for the user. */
export function addFailure(cause: unknown, doc: string, folder: Folder): string {
	const status = cause instanceof ApiError ? cause.status : undefined;
	if (status === 409) return `„${doc}“ passt nicht zu den Regeln von „${folder.name}“.`;
	if (status === 400) return `Den Tag von „${folder.name}“ gibt es nicht mehr.`;
	return `„${doc}“ konnte nicht in „${folder.name}“ gelegt werden.`;
}

/** Puts documents into folders. The folders themselves are the saved searches. */
class FoldersState {
	contents = $state.raw<ReadonlyMap<string, FolderContent>>(new Map());
	/** The document that is being dragged to a folder. */
	dragged = $state.raw<Document | null>(null);
	notice = $state.raw<FolderNotice | null>(null);
	private generation = 0;
	private contentsRequest = 0;
	private noticeTimer: ReturnType<typeof setTimeout> | undefined;

	async loadContents(): Promise<void> {
		const { generation } = this;
		const request = (this.contentsRequest += 1);
		const contents = await api.getFolderContents();
		// The user may have logged out, or a newer request is on the way.
		if (generation !== this.generation || request !== this.contentsRequest) return;
		this.contents = new Map(contents.map((content) => [content.id, content]));
	}

	/** Returns the tags that the document did not have before. */
	async add(folder: Folder, documentId: string): Promise<string[]> {
		const { document, addedTagIds } = await api.addToFolder(folder.id, documentId);
		this.show(document);
		return addedTagIds;
	}

	async removeTags(documentId: string, tagIds: string[]): Promise<void> {
		// Other tags may have changed since the document was loaded.
		const { tags } = await api.getDocument(documentId);
		const remaining = tags.map(({ id }) => id).filter((id) => !tagIds.includes(id));
		this.show(await api.updateDocument(documentId, { tagIds: remaining }));
	}

	/** Adds the document and says what happened, with a way back. */
	async drop(folder: Folder, doc: Document): Promise<void> {
		const title = displayTitle(doc);
		const { generation } = this;
		try {
			const added = await this.add(folder, doc.id);
			if (generation !== this.generation) return;
			if (added.length === 0) {
				this.notify({ text: `„${title}“ liegt schon in „${folder.name}“.` });
				return;
			}
			this.notify({
				text: `„${title}“ liegt jetzt in „${folder.name}“.`,
				undo: () => this.undo(doc, added)
			});
		} catch (cause) {
			if (generation !== this.generation) return;
			this.notify({ text: addFailure(cause, title, folder), failed: true });
		}
	}

	closeNotice(): void {
		clearTimeout(this.noticeTimer);
		this.notice = null;
	}

	/** Attributes that let people drag a document to a folder in the navigation. */
	dragSource(doc: Document) {
		// On touch screens a long press opens the menu, which also has the folders.
		const hasMouse =
			typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;
		const hasTarget = savedSearches.pinned.some(({ filter }) => acceptsDocuments(filter));
		if (!hasMouse || !hasTarget) return {};
		return {
			draggable: true,
			ondragstart: (event: DragEvent) => {
				// Firefox does not start without data.
				event.dataTransfer?.setData('text/plain', displayTitle(doc));
				if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy';
				this.dragged = doc;
			},
			ondragend: () => (this.dragged = null)
		};
	}

	reset(): void {
		this.generation += 1;
		this.contents = new Map();
		this.dragged = null;
		this.closeNotice();
	}

	private async undo(doc: Document, tagIds: string[]): Promise<void> {
		this.closeNotice();
		try {
			await this.removeTags(doc.id, tagIds);
		} catch {
			this.notify({ text: 'Das konnte nicht rückgängig gemacht werden.', failed: true });
		}
	}

	private show(document: Document): void {
		documentList.update(document);
		// It may have left the list, for example the one of the documents without tags.
		void documentList.reload();
	}

	private notify(notice: FolderNotice): void {
		this.closeNotice();
		this.notice = notice;
		this.noticeTimer = setTimeout(() => (this.notice = null), NOTICE_MS);
	}
}

export const folders = new FoldersState();
