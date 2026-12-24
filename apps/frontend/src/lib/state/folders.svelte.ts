import { api, type CreateFolderInput, type Folder, type UpdateFolderInput } from '$lib/api';
import {
	documentsWithin,
	folderLabel,
	folderPath,
	folderTree
} from '$lib/components/folders/folder-tree';

function sorted(folders: Folder[]): Folder[] {
	return [...folders].sort(
		(left, right) =>
			Number(right.pinned) - Number(left.pinned) ||
			left.name.localeCompare(right.name, 'de', { numeric: true })
	);
}

/** The folders of the user, shared by all places that show or fill them. */
class FoldersState {
	all = $state.raw<Folder[]>([]);
	/** Documents without a folder. */
	unfiledCount = $state(0);
	loaded = $state(false);
	failed = $state(false);
	tree = $derived(folderTree(this.all));
	private generation = 0;

	/** Loads the folders again, because the document counts change all the time. */
	async load(): Promise<void> {
		const generation = (this.generation += 1);
		this.failed = false;
		try {
			const [folders, unfiled] = await Promise.all([
				api.getFolders(),
				api.getDocumentPage({ unfiled: true }, { limit: 1 })
			]);
			// Another request may be newer, or the user logged out in the meantime.
			if (generation !== this.generation) return;
			this.all = sorted(folders);
			this.unfiledCount = unfiled.total ?? 0;
			this.loaded = true;
		} catch (error) {
			if (generation !== this.generation) return;
			this.failed = true;
			console.error('Ordner nicht geladen:', error);
		}
	}

	async create(input: CreateFolderInput): Promise<Folder> {
		const folder = await api.createFolder(input);
		this.all = sorted([...this.all.filter(({ id }) => id !== folder.id), folder]);
		return folder;
	}

	async update(id: string, input: UpdateFolderInput): Promise<Folder> {
		const folder = await api.updateFolder(id, input);
		this.all = sorted(this.all.map((entry) => (entry.id === id ? folder : entry)));
		return folder;
	}

	find(id: string | null | undefined): Folder | undefined {
		return this.all.find((folder) => folder.id === id);
	}

	children(parentId: string | null): Folder[] {
		return this.all.filter((folder) => folder.parentId === parentId);
	}

	path(id: string | null | undefined): Folder[] {
		return folderPath(this.all, id);
	}

	/** Name of the folder with the folders around it, such as "Haus › Strom". */
	label(id: string | null | undefined): string {
		return folderLabel(this.all, id);
	}

	documentsWithin(id: string): number {
		return documentsWithin(this.all, id);
	}

	reset(): void {
		this.generation += 1;
		this.all = [];
		this.unfiledCount = 0;
		this.loaded = false;
		this.failed = false;
	}
}

export const foldersState = new FoldersState();
