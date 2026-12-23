import { api, type DocumentDetails, type UpdateDocumentInput } from '$lib/api';

export type SaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'failed';

const TYPING_DELAY_MS = 600;

/** Saves on the way, by document. They continue after their form is closed. */
const runningSaves = new Map<string, Promise<void>>();

/** Loads a document including changes that are still being saved. */
export async function loadSavedDocument(id: string): Promise<DocumentDetails> {
	await runningSaves.get(id);
	return api.getDocument(id);
}

/**
 * Saves changes of one document shortly after they are made. Requests never
 * overlap, so an older value cannot overwrite a newer one. After an error the
 * changes are kept for the next attempt.
 */
export class MetadataAutosave {
	status = $state<SaveStatus>('idle');
	private pending: UpdateDocumentInput = {};
	private timer: ReturnType<typeof setTimeout> | undefined;
	private running: Promise<void> | null = null;

	constructor(
		private readonly documentId: string,
		private readonly onSaved: (doc: DocumentDetails) => void
	) {}

	get hasUnsavedChanges(): boolean {
		return this.status !== 'idle' && this.status !== 'saved';
	}

	/** For text fields: waits until the person stops typing. */
	changeSoon(changes: UpdateDocumentInput): void {
		this.add(changes);
		this.timer = setTimeout(() => void this.flush(), TYPING_DELAY_MS);
	}

	changeNow(changes: UpdateDocumentInput): void {
		this.add(changes);
		void this.flush();
	}

	flush(): Promise<void> {
		clearTimeout(this.timer);
		if (!this.running) {
			const save = this.save().finally(() => {
				this.running = null;
				if (runningSaves.get(this.documentId) === save) runningSaves.delete(this.documentId);
			});
			this.running = save;
			runningSaves.set(this.documentId, save);
		}
		return this.running;
	}

	private add(changes: UpdateDocumentInput): void {
		clearTimeout(this.timer);
		this.pending = { ...this.pending, ...changes };
		this.status = 'pending';
	}

	private async save(): Promise<void> {
		while (Object.keys(this.pending).length > 0) {
			const changes = this.pending;
			this.pending = {};
			this.status = 'saving';
			try {
				this.onSaved(await api.updateDocument(this.documentId, changes));
				this.status = 'saved';
			} catch {
				this.pending = { ...changes, ...this.pending };
				this.status = 'failed';
				return;
			}
		}
	}
}
