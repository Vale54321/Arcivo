import { File as FileIcon, FileImage, FileSpreadsheet, FileText } from '@lucide/svelte';
import type { DocumentTaskType } from '@arcivo/api-contracts';
import type { Document } from '$lib/api';

/** The title set by the user, otherwise the original filename. */
export function displayTitle(doc: Pick<Document, 'name' | 'title'>): string {
	return doc.title ?? doc.name;
}

/** The date on the document if the user set one, otherwise the date of the file. */
export function displayDate(doc: Pick<Document, 'documentDate' | 'fileCreatedAt'>): string {
	// A date without time would be read as UTC, which can be another day here.
	return new Date(
		doc.documentDate ? `${doc.documentDate}T00:00` : doc.fileCreatedAt
	).toLocaleDateString('de-DE');
}

export function mimeIcon(mimeType: string) {
	if (mimeType.startsWith('image/')) return FileImage;
	if (mimeType.includes('pdf')) return FileText;
	if (mimeType.includes('sheet') || mimeType.includes('excel')) return FileSpreadsheet;
	return FileIcon;
}

export function mimeLabel(mimeType: string): string {
	const map: Record<string, string> = {
		'application/pdf': 'PDF',
		'application/msword': 'Word',
		'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word',
		'application/vnd.oasis.opendocument.text': 'ODT',
		'application/vnd.ms-excel': 'Excel',
		'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'Excel',
		'application/vnd.oasis.opendocument.spreadsheet': 'ODS',
		'application/vnd.ms-powerpoint': 'PowerPoint',
		'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'PowerPoint',
		'application/vnd.oasis.opendocument.presentation': 'ODP'
	};

	if (map[mimeType]) return map[mimeType];
	if (mimeType.startsWith('image/')) return mimeType.split('/')[1].toUpperCase();
	if (mimeType.startsWith('text/')) return mimeType.split('/')[1].toUpperCase();
	return mimeType.split('/')[1]?.toUpperCase() || 'UNKNOWN';
}

export function formatSize(bytes: number): string {
	if (bytes >= 1_048_576) return (bytes / 1_048_576).toFixed(1) + ' MB';
	if (bytes >= 1_024) return (bytes / 1024).toFixed(0) + ' KB';
	return bytes + ' B';
}

export function truncateFilename(name: string, maxLength = 20): string {
	if (name.length <= maxLength) return name;
	const dotIndex = name.lastIndexOf('.');
	const ext = dotIndex !== -1 ? name.slice(dotIndex) : '';
	const base = dotIndex !== -1 ? name.slice(0, dotIndex) : name;
	const truncated = base.slice(0, maxLength - ext.length - 3);
	return truncated + '...' + ext;
}

/** The archive version is always a PDF, whatever the original was. */
export function archiveFilename(name: string): string {
	return name.replace(/\.[a-z0-9]{1,5}$/i, '') + '.pdf';
}

/** Says what is missing. A failed conversion comes first, because the other steps need it. */
export function describeFailure(failedSteps: DocumentTaskType[]): string {
	if (failedSteps.includes('conversion')) return 'Archivversion konnte nicht erstellt werden';
	const thumbnail = failedSteps.includes('thumbnail');
	const text = failedSteps.includes('text');
	if (thumbnail && text) return 'Vorschau und Text für die Suche fehlen';
	return text ? 'Text für die Suche fehlt' : 'Vorschau konnte nicht erstellt werden';
}
