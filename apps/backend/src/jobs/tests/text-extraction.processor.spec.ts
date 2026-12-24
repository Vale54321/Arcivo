import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { DocumentRepository } from 'document/document.repository';
import { StorageBucket } from 'storage/storage.interface';
import { StorageService } from 'storage/storage.service';
import type { DocumentJobData } from '../interfaces/job-data.interface';
import type { DocumentTaskService } from '../document-task.service';
import { TextExtractionProcessor } from '../processors/text-extraction.processor';

const pdfToText = jest.fn();

jest.mock('kysely', () => ({ Kysely: class Kysely {} }));
// Poppler is a system program that is only installed in the container image.
jest.mock('node-poppler', () => ({
  Poppler: class Poppler {
    pdfToText = (...args: unknown[]): unknown => pdfToText(...args);
  },
}));

const documentId = '11111111-1111-4111-8111-111111111111';

describe(TextExtractionProcessor.name, () => {
  const findById = jest.fn();
  const update = jest.fn();
  const resolveFilePath = jest.fn();
  const job = { id: 'job', data: { documentId } } as Job<DocumentJobData>;
  let processor: TextExtractionProcessor;

  beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    findById.mockResolvedValue({ id: documentId });
    resolveFilePath.mockResolvedValue('/archive.pdf');
    processor = new TextExtractionProcessor(
      { findById, update } as unknown as DocumentRepository,
      { resolveFilePath } as unknown as StorageService,
      { started: jest.fn(), completed: jest.fn() } as unknown as DocumentTaskService,
    );
  });

  afterEach(() => jest.restoreAllMocks());

  it('saves the text of the archive page by page', async () => {
    pdfToText.mockResolvedValue('First page  \n\n\x0c  Second page\n\x0c');

    await processor.process(job);

    expect(resolveFilePath).toHaveBeenCalledWith(documentId, '.pdf', StorageBucket.ARCHIVE);
    expect(pdfToText).toHaveBeenCalledWith('/archive.pdf', undefined, expect.anything());
    expect(update).toHaveBeenCalledWith(documentId, {
      textContent: '[PAGE 1]\nFirst page\n\n[PAGE 2]\n  Second page',
    });
  });

  it('saves an empty text for documents without text', async () => {
    pdfToText.mockResolvedValue('\x0c \n\x0c');

    await processor.process(job);

    expect(update).toHaveBeenCalledWith(documentId, { textContent: '' });
  });

  it('fails without changing the document, so that the job is retried', async () => {
    pdfToText.mockRejectedValue(new Error('broken PDF'));
    await expect(processor.process(job)).rejects.toThrow('broken PDF');

    findById.mockResolvedValue(undefined);
    await expect(processor.process(job)).rejects.toThrow('not found');
    expect(update).not.toHaveBeenCalled();
  });
});
