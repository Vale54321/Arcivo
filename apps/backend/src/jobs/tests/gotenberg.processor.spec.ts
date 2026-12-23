import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_EVENTS } from '@arcivo/api-contracts';
import type { Job } from 'bullmq';
import { HtmlConverter, LibreOffice, MarkdownConverter, PDFEngines } from 'chromiumly';
import { DocumentRepository } from 'document/document.repository';
import { getMimeType } from 'document/utils/file-type';
import { EventService } from 'events/event.service';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { StorageBucket } from 'storage/storage.interface';
import { StorageService } from 'storage/storage.service';
import type { PdfConversionJobData } from '../interfaces/job-data.interface';
import { JobService } from '../job.service';
import { GotenbergProcessor } from '../processors/gotenberg.processor';

jest.mock('kysely', () => ({ Kysely: class Kysely {} }));
// Gotenberg itself is covered by the end-to-end tests.
jest.mock('chromiumly', () => ({
  LibreOffice: { convert: jest.fn() },
  PDFEngines: { convert: jest.fn() },
  HtmlConverter: jest.fn(),
  MarkdownConverter: jest.fn(),
  PdfFormat: { A_2b: 'PDF/A-2b' },
}));

const documentId = '11111111-1111-4111-8111-111111111111';
const ownerId = '22222222-2222-4222-8222-222222222222';
const pdf = Buffer.from('plain pdf');
const pdfa = Buffer.from('archive pdf');

describe(GotenbergProcessor.name, () => {
  const findById = jest.fn();
  const existsAfterPendingDeletion = jest.fn();
  const addThumbnailJob = jest.fn();
  const addTextExtractionJob = jest.fn();
  const publish = jest.fn();
  const convertHtml = jest.fn();
  const convertMarkdown = jest.fn();
  const convertOffice = jest.mocked(LibreOffice.convert);
  const convertPdf = jest.mocked(PDFEngines.convert);

  let root: string;
  let storage: StorageService;
  let processor: GotenbergProcessor;

  const job = (attemptsMade = 0) =>
    ({
      id: 'job',
      data: { documentId },
      attemptsMade,
      opts: { attempts: 3 },
    }) as Job<PdfConversionJobData>;

  function useDocument(name: string): void {
    findById.mockResolvedValue({ ownerId, extension: extname(name), mimeType: getMimeType(name) });
  }

  const originalPath = (extension: string) =>
    storage.resolveFilePath(documentId, extension, StorageBucket.UPLOAD);
  const readArchive = async () =>
    readFile(await storage.resolveFilePath(documentId, '.pdf', StorageBucket.ARCHIVE));

  beforeEach(async () => {
    jest.resetAllMocks();
    for (const level of ['log', 'error', 'debug'] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation();
    }
    jest.mocked(HtmlConverter).mockImplementation(() => ({ convert: convertHtml }) as never);
    jest
      .mocked(MarkdownConverter)
      .mockImplementation(() => ({ convert: convertMarkdown }) as never);
    existsAfterPendingDeletion.mockResolvedValue(true);
    convertHtml.mockResolvedValue(pdf);
    convertPdf.mockResolvedValue(pdfa);
    convertOffice.mockResolvedValue(pdfa);

    root = await mkdtemp(join(tmpdir(), 'arcivo-gotenberg-'));
    storage = new StorageService({ getOrThrow: () => root } as unknown as ConfigService);
    processor = new GotenbergProcessor(
      { findById, existsAfterPendingDeletion } as unknown as DocumentRepository,
      storage,
      { addThumbnailJob, addTextExtractionJob } as unknown as JobService,
      { publish } as unknown as EventService,
    );
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await rm(root, { recursive: true, force: true });
  });

  it('stores the archive and starts the next steps', async () => {
    useDocument('scan.pdf');

    await processor.process(job());

    expect(convertPdf).toHaveBeenCalledWith({
      files: [await originalPath('.pdf')],
      pdfa: 'PDF/A-2b',
    });
    await expect(readArchive()).resolves.toEqual(pdfa);
    expect(addThumbnailJob).toHaveBeenCalledWith(documentId);
    expect(addTextExtractionJob).toHaveBeenCalledWith(documentId);
    expect(publish).not.toHaveBeenCalled();
  });

  it.each(['letter.docx', 'table.ods', 'notes.txt', 'table.csv'])(
    'converts %s with LibreOffice',
    async (name) => {
      useDocument(name);

      await processor.process(job());

      expect(convertOffice).toHaveBeenCalledWith({
        files: [await originalPath(extname(name))],
        pdfa: 'PDF/A-2b',
      });
      expect(convertPdf).not.toHaveBeenCalled();
      await expect(readArchive()).resolves.toEqual(pdfa);
    },
  );

  it('converts HTML to PDF first and to PDF/A afterwards', async () => {
    useDocument('page.html');

    await processor.process(job());

    expect(convertHtml).toHaveBeenCalledWith({ html: await originalPath('.html') });
    expect(convertPdf).toHaveBeenCalledWith({ files: [pdf], pdfa: 'PDF/A-2b' });
    await expect(readArchive()).resolves.toEqual(pdfa);
  });

  it('converts Markdown with a template that is removed afterwards', async () => {
    useDocument('notes.md');
    let template = '';
    let templatePath = '';
    convertMarkdown.mockImplementation(async ({ html }: { html: string }) => {
      templatePath = html;
      template = await readFile(html, 'utf8');
      return pdf;
    });

    await processor.process(job());

    expect(convertMarkdown).toHaveBeenCalledWith({
      html: templatePath,
      markdown: await originalPath('.md'),
    });
    expect(template).toContain('{{ toHTML "file.md" }}');
    expect(existsSync(templatePath)).toBe(false);
    await expect(readArchive()).resolves.toEqual(pdfa);
  });

  it('removes the Markdown template after a failure too', async () => {
    useDocument('notes.md');
    let templatePath = '';
    convertMarkdown.mockImplementation(({ html }: { html: string }) => {
      templatePath = html;
      return Promise.reject(new Error('Gotenberg is down'));
    });

    await expect(processor.process(job())).rejects.toThrow('Gotenberg is down');

    expect(templatePath).not.toBe('');
    expect(existsSync(templatePath)).toBe(false);
  });

  it('tells the owner about a failure only after the last attempt', async () => {
    useDocument('letter.docx');
    convertOffice.mockRejectedValue(new Error('Gotenberg is down'));

    await expect(processor.process(job(0))).rejects.toThrow('Gotenberg is down');
    await expect(processor.process(job(1))).rejects.toThrow('Gotenberg is down');
    expect(publish).not.toHaveBeenCalled();

    await expect(processor.process(job(2))).rejects.toThrow('Gotenberg is down');
    expect(publish.mock.calls).toEqual([
      [ownerId, APP_EVENTS.DOCUMENT_THUMBNAIL_FAILED, { documentId }],
    ]);
    expect(addThumbnailJob).not.toHaveBeenCalled();
    expect(addTextExtractionJob).not.toHaveBeenCalled();
  });

  it('leaves no archive behind when the document is deleted in the meantime', async () => {
    useDocument('letter.docx');
    existsAfterPendingDeletion.mockImplementation(async () => {
      // The check is only reliable after the file was written.
      await expect(readArchive()).resolves.toEqual(pdfa);
      return false;
    });

    await processor.process(job());

    await expect(readArchive()).rejects.toMatchObject({ code: 'ENOENT' });
    expect(addThumbnailJob).not.toHaveBeenCalled();
    expect(addTextExtractionJob).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
  });

  it('fails for unsupported types and deleted documents', async () => {
    useDocument('photo.png');
    await expect(processor.process(job())).rejects.toThrow('Unsupported document MIME type');

    findById.mockResolvedValue(undefined);
    await expect(processor.process(job(2))).rejects.toThrow('not found');
    expect(publish).not.toHaveBeenCalled();
  });
});
