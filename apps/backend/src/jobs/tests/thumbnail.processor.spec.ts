import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_EVENTS } from '@arcivo/api-contracts';
import type { Job } from 'bullmq';
import { DocumentRepository } from 'document/document.repository';
import { EventService } from 'events/event.service';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { StorageBucket } from 'storage/storage.interface';
import { StorageService } from 'storage/storage.service';
import type { ThumbnailJobData } from '../interfaces/job-data.interface';
import { ThumbnailProcessor } from '../processors/thumbnail.processor';

const pdfToPpm = jest.fn();

jest.mock('kysely', () => ({ Kysely: class Kysely {} }));
// Poppler is a system program that is only installed in the container image.
jest.mock('node-poppler', () => ({
  Poppler: class Poppler {
    pdfToPpm = (...args: unknown[]): unknown => pdfToPpm(...args);
  },
}));

const documentId = '11111111-1111-4111-8111-111111111111';
const ownerId = '22222222-2222-4222-8222-222222222222';

describe(ThumbnailProcessor.name, () => {
  const findById = jest.fn();
  const update = jest.fn();
  const publish = jest.fn();

  let root: string;
  let storage: StorageService;
  let processor: ThumbnailProcessor;

  const job = (attemptsMade = 0) =>
    ({
      id: 'job',
      data: { documentId },
      attemptsMade,
      opts: { attempts: 3 },
    }) as Job<ThumbnailJobData>;
  const thumbnailPath = (extension: string) =>
    storage.resolveFilePath(documentId, extension, StorageBucket.THUMBS);

  beforeEach(async () => {
    jest.resetAllMocks();
    for (const level of ['log', 'warn', 'error'] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation();
    }
    pdfToPpm.mockImplementation((_source: string, target: string) =>
      sharp({ create: { width: 20, height: 30, channels: 3, background: 'white' } })
        .png()
        .toFile(`${target}.png`),
    );

    update.mockResolvedValue({ id: documentId });
    root = await mkdtemp(join(tmpdir(), 'arcivo-thumbnail-'));
    storage = new StorageService({ getOrThrow: () => root } as unknown as ConfigService);
    processor = new ThumbnailProcessor(
      { findById, update } as unknown as DocumentRepository,
      storage,
      { publish } as unknown as EventService,
    );
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await rm(root, { recursive: true, force: true });
  });

  it.each([
    ['the uploaded PDF', 'application/pdf', '.pdf', StorageBucket.UPLOAD],
    ['the archive of other documents', 'text/plain', '.txt', StorageBucket.ARCHIVE],
  ])('creates a WebP image from %s', async (_source, mimeType, extension, bucket) => {
    findById.mockResolvedValue({ ownerId, extension, mimeType });

    await processor.process(job());

    expect(pdfToPpm).toHaveBeenCalledWith(
      await storage.resolveFilePath(documentId, '.pdf', bucket),
      await thumbnailPath(''),
      expect.objectContaining({ firstPageToConvert: 1, lastPageToConvert: 1, pngFile: true }),
    );
    await expect(sharp(await thumbnailPath('.webp')).metadata()).resolves.toMatchObject({
      format: 'webp',
      width: 20,
      height: 30,
    });
    expect(existsSync(await thumbnailPath('.png'))).toBe(false);
    expect(update).toHaveBeenCalledWith(documentId, { hasThumbnail: true });
    expect(publish.mock.calls).toEqual([
      [ownerId, APP_EVENTS.DOCUMENT_THUMBNAIL_GENERATED, { documentId }],
    ]);
  });

  it('tells the owner about a failure only after the last attempt', async () => {
    findById.mockResolvedValue({ ownerId, extension: '.pdf', mimeType: 'application/pdf' });
    pdfToPpm.mockRejectedValue(new Error('broken PDF'));

    await expect(processor.process(job(0))).rejects.toThrow('broken PDF');
    await expect(processor.process(job(1))).rejects.toThrow('broken PDF');
    expect(publish).not.toHaveBeenCalled();

    await expect(processor.process(job(2))).rejects.toThrow('broken PDF');
    expect(publish.mock.calls).toEqual([
      [ownerId, APP_EVENTS.DOCUMENT_THUMBNAIL_FAILED, { documentId }],
    ]);
    expect(update).not.toHaveBeenCalled();
  });

  it('removes the temporary image when it cannot be saved', async () => {
    findById.mockResolvedValue({ ownerId, extension: '.pdf', mimeType: 'application/pdf' });
    update.mockRejectedValue(new Error('database unavailable'));

    await expect(processor.process(job())).rejects.toThrow('database unavailable');

    expect(existsSync(await thumbnailPath('.png'))).toBe(false);
  });

  it('leaves no files behind when the document is deleted in the meantime', async () => {
    findById.mockResolvedValue({ ownerId, extension: '.pdf', mimeType: 'application/pdf' });
    update.mockResolvedValue(undefined);

    await processor.process(job());

    expect(existsSync(await thumbnailPath('.webp'))).toBe(false);
    expect(existsSync(await thumbnailPath('.png'))).toBe(false);
    expect(publish).not.toHaveBeenCalled();
  });

  it('fails for deleted documents', async () => {
    findById.mockResolvedValue(undefined);

    await expect(processor.process(job(2))).rejects.toThrow('not found');
    expect(publish).not.toHaveBeenCalled();
  });
});
