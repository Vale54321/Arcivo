import { api, ApiError, type UploadResult } from '$lib/api';
import { displayTitle } from '$lib/components/documents/document-formatters';
import { documentList } from './document-list.svelte';
import { foldersState } from './folders.svelte';

const MESSAGE_MS = 6000;

export type UploadMessage = { id: number; msg: string; type: 'success' | 'error' | 'info' };

export interface UploadOptions {
	/** The folder for new documents. */
	folderId?: string;
}

function computeChecksum(file: File): Promise<string> {
	return file.arrayBuffer().then(
		(buffer) =>
			new Promise<string>((resolve, reject) => {
				const worker = new Worker(new URL('../checksum.worker.ts', import.meta.url), {
					type: 'module'
				});
				worker.onmessage = (e: MessageEvent<string>) => {
					worker.terminate();
					resolve(e.data);
				};
				worker.onerror = (e) => {
					worker.terminate();
					reject(new Error(e.message || 'Die Datei konnte nicht gelesen werden.'));
				};
				worker.postMessage(buffer, [buffer]);
			})
	);
}

/** The running uploads. They continue, and stay visible, when another folder is opened. */
class UploadsState {
	pendingFile = $state<string | null>(null);
	checksumming = $state(false);
	progress = $state(0);
	messages = $state.raw<UploadMessage[]>([]);
	private lastMessageId = 0;

	async upload(files: Iterable<File>, options: UploadOptions = {}): Promise<void> {
		this.messages = [];
		// Copied before the first `await`, because the list can be emptied.
		for (const file of Array.from(files)) await this.uploadFile(file, options);
	}

	dismiss(id: number): void {
		this.messages = this.messages.filter((message) => message.id !== id);
	}

	reset(): void {
		this.messages = [];
	}

	private async uploadFile(file: File, { folderId }: UploadOptions): Promise<void> {
		this.pendingFile = file.name;
		this.progress = 0;
		this.checksumming = true;
		try {
			const checksum = await computeChecksum(file);
			this.checksumming = false;
			const result = await api.uploadDocument(file, {
				checksum,
				folderId,
				onProgress: (percent) => {
					this.progress = percent;
				}
			});
			void documentList.reload();
			void foldersState.load();
			if (result.status === 'created') {
				this.addMessage(
					folderId
						? `"${file.name}" liegt jetzt in „${foldersState.label(folderId)}“.`
						: `"${file.name}" erfolgreich hochgeladen!`,
					'success'
				);
			} else {
				await this.explainExisting(file.name, result, folderId);
			}
		} catch (error) {
			const msg =
				error instanceof ApiError
					? `Fehler ${error.status}: ${error.message}`
					: (error as Error).message;
			this.addMessage(msg, 'error');
		} finally {
			this.checksumming = false;
			this.pendingFile = null;
			this.progress = 0;
		}
	}

	/** The document keeps its old name and place, which can differ from what was uploaded. */
	private async explainExisting(name: string, result: UploadResult, folderId?: string) {
		const doc = await api.getDocument(result.id).catch(() => null);
		const place = doc?.folderId
			? ` Es liegt in „${foldersState.label(doc.folderId)}“.`
			: doc && folderId
				? ' Es liegt noch in keinem Ordner.'
				: '';
		if (result.status === 'duplicate') {
			this.addMessage(`"${name}" existiert bereits.${place}`, 'info');
		} else {
			const title = doc ? displayTitle(doc) : name;
			this.addMessage(`"${title}" wurde aus dem Papierkorb wiederhergestellt.${place}`, 'success');
		}
	}

	/** Errors stay until they are closed, everything else disappears by itself. */
	private addMessage(msg: string, type: UploadMessage['type']): void {
		const id = ++this.lastMessageId;
		this.messages = [...this.messages, { id, msg, type }];
		if (type !== 'error') setTimeout(() => this.dismiss(id), MESSAGE_MS);
	}
}

export const uploads = new UploadsState();
