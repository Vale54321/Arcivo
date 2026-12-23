import { writable } from 'svelte/store';
import type { Document, DocumentDetails } from '$lib/api';

export const uploadOpen = writable(false);
export const searchQuery = writable('');

/** The last document whose metadata was saved, so that open lists can show the change. */
export const savedDocument = writable<DocumentDetails | null>(null);

export type DocumentViewerRequest = {
	doc: Document;
	searchQuery?: string;
};

export const documentViewer = writable<DocumentViewerRequest | null>(null);
