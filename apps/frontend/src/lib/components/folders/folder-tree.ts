import type { Folder } from '$lib/api';

export interface FolderNode {
	folder: Folder;
	/** 0 for the folders on the shelf. */
	depth: number;
}

/** The folder with all folders around it, the outermost first. Empty if it is unknown. */
export function folderPath(folders: Folder[], id: string | null | undefined): Folder[] {
	const path: Folder[] = [];
	let folder = folders.find((entry) => entry.id === id);
	while (folder && !path.includes(folder)) {
		path.unshift(folder);
		const { parentId } = folder;
		folder = folders.find((entry) => entry.id === parentId);
	}
	return path;
}

export function folderLabel(folders: Folder[], id: string | null | undefined): string {
	const path = folderPath(folders, id);
	return path.length > 0 ? path.map(({ name }) => name).join(' › ') : 'Unbekannter Ordner';
}

/** All folders in the order in which a tree shows them. */
export function folderTree(folders: Folder[], parentId: string | null = null, depth = 0) {
	const nodes: FolderNode[] = [];
	for (const folder of folders) {
		if (folder.parentId !== parentId) continue;
		nodes.push({ folder, depth }, ...folderTree(folders, folder.id, depth + 1));
	}
	return nodes;
}

/** Documents in the folder and in all folders below it. */
export function documentsWithin(folders: Folder[], id: string): number {
	return folders
		.filter((folder) => folderPath(folders, folder.id).some((entry) => entry.id === id))
		.reduce((sum, { documentCount }) => sum + documentCount, 0);
}

export function countLabel(count: number): string {
	return count === 0 ? 'Leer' : `${count} Dokument${count === 1 ? '' : 'e'}`;
}
