import { File, FileImage, FileSpreadsheet, FileText } from '@lucide/svelte';
import { describe, expect, it } from 'vitest';
import { createDocument } from '$lib/testing/fixtures';
import {
	archiveFilename,
	describeFailure,
	formatSize,
	mimeIcon,
	mimeLabel,
	monthHeadings,
	truncateFilename
} from './document-formatters';

describe('document formatters', () => {
	it.each([
		['image/png', FileImage, 'PNG'],
		['application/pdf', FileText, 'PDF'],
		['application/vnd.ms-excel', FileSpreadsheet, 'Excel'],
		['application/vnd.oasis.opendocument.spreadsheet', FileSpreadsheet, 'ODS'],
		['application/msword', File, 'Word'],
		['text/markdown', File, 'MARKDOWN'],
		['unknown', File, 'UNKNOWN']
	])('describes %s', (mimeType, icon, label) => {
		expect(mimeIcon(mimeType)).toBe(icon);
		expect(mimeLabel(mimeType)).toBe(label);
	});

	it.each([
		['jahresbericht.pdf', 'jahresbericht.pdf'],
		['Mietvertrag.DOCX', 'Mietvertrag.pdf'],
		['Bericht 2026.12.odt', 'Bericht 2026.12.pdf'],
		['ohne Endung', 'ohne Endung.pdf']
	])('names the archive version of %s', (name, expected) => {
		expect(archiveFilename(name)).toBe(expected);
	});

	it('says what is missing after a failure', () => {
		expect(describeFailure(['conversion', 'text'])).toMatch(/^Archivversion/);
		expect(describeFailure(['thumbnail'])).toMatch(/^Vorschau konnte/);
		expect(describeFailure(['text'])).toMatch(/^Text/);
		expect(describeFailure(['text', 'thumbnail'])).toMatch(/^Vorschau und Text/);
	});

	it.each([
		[0, '0 B'],
		[1023, '1023 B'],
		[1024, '1 KB'],
		[1_048_576, '1.0 MB'],
		[2_621_440, '2.5 MB']
	])('formats %i bytes', (bytes, expected) => {
		expect(formatSize(bytes)).toBe(expected);
	});

	it.each([
		['invoice.pdf', 'invoice.pdf'],
		['a-very-long-invoice-name.pdf', 'a-very-long-i....pdf'],
		['a-very-long-name-without-extension', 'a-very-long-name-...']
	])('shortens %s to at most 20 characters', (name, expected) => {
		expect(truncateFilename(name)).toBe(expected);
		expect(truncateFilename(name).length).toBeLessThanOrEqual(20);
	});
});

describe('monthHeadings', () => {
	const doc = (id: string, documentDate: string) => createDocument({ id, documentDate });
	const docs = [doc('a', '2026-03-31'), doc('b', '2026-03-01'), doc('c', '2025-03-01')];

	it('marks the first document of every month', () => {
		expect([...monthHeadings(docs, 'date-desc')]).toEqual([
			['a', 'März 2026'],
			['c', 'März 2025']
		]);
		expect(monthHeadings(docs, 'title-asc').size).toBe(0);
	});
});
