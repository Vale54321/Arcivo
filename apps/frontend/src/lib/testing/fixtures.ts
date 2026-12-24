import type { Document, Folder, User } from '$lib/api';

export function createDocument(overrides: Partial<Document> = {}): Document {
	return {
		id: '11111111-1111-4111-8111-111111111111',
		name: 'Rechnung.pdf',
		title: null,
		documentDate: null,
		tags: [],
		folderId: null,
		size: 2048,
		mimeType: 'application/pdf',
		fileCreatedAt: '2026-08-01T12:00:00.000Z',
		createdAt: '2026-08-02T12:00:00.000Z',
		hasThumbnail: false,
		processingState: 'ready',
		failedSteps: [],
		...overrides
	};
}

export function createFolder(overrides: Partial<Folder> = {}): Folder {
	return {
		id: '55555555-5555-4555-8555-555555555555',
		parentId: null,
		name: 'Haus',
		color: 'blue',
		pinned: false,
		documentCount: 0,
		...overrides
	};
}

export function createUser(overrides: Partial<User> = {}): User {
	return {
		id: '22222222-2222-4222-8222-222222222222',
		email: 'ada@example.com',
		displayName: 'Ada Lovelace',
		isAdmin: false,
		hasPassword: true,
		identityProviders: [],
		pictureUrl: null,
		adminManagedBy: null,
		createdAt: '2026-08-01T12:00:00.000Z',
		updatedAt: '2026-08-01T12:00:00.000Z',
		...overrides
	};
}

/** A promise that the test settles itself, to look at the page in between. */
export function createDeferred<T>() {
	let resolve!: (value: T) => void;
	let reject!: (cause: unknown) => void;
	const promise = new Promise<T>((onResolve, onReject) => {
		resolve = onResolve;
		reject = onReject;
	});
	return { promise, resolve, reject };
}
