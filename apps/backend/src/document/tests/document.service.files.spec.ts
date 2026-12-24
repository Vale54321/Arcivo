import { BadRequestException, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { DocumentTaskService } from 'jobs/document-task.service';
import { FolderService } from 'folder/folder.service';
import { JobService } from 'jobs/job.service';
import { LoggingService } from 'logging/logging.service';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { StorageBucket } from 'storage/storage.interface';
import { StorageService } from 'storage/storage.service';
import { TagService } from 'tag/tag.service';
import { DocumentFilterRepository } from '../document-filter.repository';
import { DocumentRepository, type DocumentWithTags } from '../document.repository';
import { DocumentService } from '../document.service';
import { FileHashService } from '../services/file-hash.service';

jest.mock('kysely', () => ({ Kysely: class Kysely {} }));

const ownerId = '22222222-2222-4222-8222-222222222222';
const id = '11111111-1111-4111-8111-111111111111';
const folderId = '33333333-3333-4333-8333-333333333333';
// printf 'content' | sha1sum
const contentSha1 = '040f06fd774092478d450774f5ba30c5da78acc8';

/** Uses real files, because uploads and downloads are mostly file handling. */
describe(`${DocumentService.name} with files`, () => {
  const repository = {
    create: jest.fn(),
    deleteById: jest.fn(),
    findAll: jest.fn(),
    findByChecksum: jest.fn(),
    findByIdForOwner: jest.fn(),
    findThumbnailStateForOwner: jest.fn(),
  };
  const addPdfConversionJob = jest.fn();
  const assertFolderOwned = jest.fn();

  const document: DocumentWithTags = {
    id,
    checksum: Buffer.from(contentSha1, 'hex'),
    name: 'letter.docx',
    extension: '.docx',
    size: 7,
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ownerId,
    fileCreatedAt: new Date('2026-08-01T00:00:00.000Z'),
    createdAt: new Date('2026-08-02T00:00:00.000Z'),
    hasThumbnail: false,
    processingState: 'processing',
    failedSteps: [],
    textContent: null,
    deletedAt: null,
    title: null,
    documentDate: null,
    effectiveDate: '2026-08-01',
    notes: null,
    customFields: [],
    folderId: null,
    tags: [],
  };

  let root: string;
  let storage: StorageService;
  let service: DocumentService;

  beforeEach(async () => {
    jest.resetAllMocks();
    jest.spyOn(Logger.prototype, 'debug').mockImplementation();
    root = await mkdtemp(join(tmpdir(), 'arcivo-document-'));
    storage = new StorageService({ getOrThrow: () => root } as unknown as ConfigService);
    const loggingService = {
      setContext: jest.fn(),
      log: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      debug: jest.fn(),
    } as unknown as LoggingService;
    service = new DocumentService(
      repository as unknown as DocumentRepository,
      { addPdfConversionJob } as unknown as JobService,
      storage,
      loggingService,
      new FileHashService(loggingService),
      {} as TagService,
      {} as DocumentFilterRepository,
      {} as DocumentTaskService,
      { assertOwned: assertFolderOwned } as unknown as FolderService,
    );
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await rm(root, { recursive: true, force: true });
  });

  describe('upload', () => {
    let upload: Express.Multer.File;

    beforeEach(async () => {
      const path = join(root, 'temporary-upload');
      await writeFile(path, 'content');
      upload = { path, size: 7 } as Express.Multer.File;
      repository.findByChecksum.mockResolvedValue(null);
      repository.create.mockResolvedValue(document);
    });

    it('stores the file and starts the conversion', async () => {
      await expect(
        service.uploadDocument(
          ownerId,
          { fileCreatedAt: '2026-08-01T00:00:00.000Z' },
          upload,
          'Letter.DOCX',
        ),
      ).resolves.toEqual({ status: 'created', id });

      expect(repository.create).toHaveBeenCalledWith({
        checksum: contentSha1,
        name: 'Letter.DOCX',
        extension: '.docx',
        size: 7,
        mimeType: document.mimeType,
        ownerId,
        fileCreatedAt: new Date('2026-08-01T00:00:00.000Z'),
        folderId: null,
      });
      const stored = await storage.resolveFilePath(id, '.docx', StorageBucket.UPLOAD);
      await expect(readFile(stored, 'utf8')).resolves.toBe('content');
      expect(existsSync(upload.path)).toBe(false);
      expect(addPdfConversionJob).toHaveBeenCalledWith(id);
    });

    it('puts the document into the given folder', async () => {
      await service.uploadDocument(ownerId, { folderId }, upload, 'letter.docx');

      expect(assertFolderOwned).toHaveBeenCalledWith(ownerId, folderId);
      expect(repository.create).toHaveBeenCalledWith(expect.objectContaining({ folderId }));
    });

    it('rejects an unknown folder and removes the temporary file', async () => {
      assertFolderOwned.mockRejectedValue(new BadRequestException());

      await expect(
        service.uploadDocument(ownerId, { folderId }, upload, 'letter.docx'),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(repository.create).not.toHaveBeenCalled();
      expect(existsSync(upload.path)).toBe(false);
    });

    it('does not store known content again', async () => {
      repository.findByChecksum.mockResolvedValue({ id, deletedAt: null });

      await expect(service.uploadDocument(ownerId, {}, upload, 'copy.docx')).resolves.toEqual({
        status: 'duplicate',
        id,
      });

      expect(repository.findByChecksum).toHaveBeenCalledWith(ownerId, contentSha1);
      expect(repository.create).not.toHaveBeenCalled();
      expect(addPdfConversionJob).not.toHaveBeenCalled();
      expect(existsSync(upload.path)).toBe(false);
    });

    it('removes the temporary file and reports the error when saving fails', async () => {
      const failure = new Error('database unavailable');
      repository.create.mockRejectedValue(failure);

      await expect(service.uploadDocument(ownerId, {}, upload, 'letter.docx')).rejects.toBe(
        failure,
      );

      expect(existsSync(upload.path)).toBe(false);
      expect(addPdfConversionJob).not.toHaveBeenCalled();
    });
  });

  describe('failed upload', () => {
    let upload: Express.Multer.File;
    const failure = new Error('queue unavailable');

    beforeEach(async () => {
      const path = join(root, 'temporary-upload');
      await writeFile(path, 'content');
      upload = { path, size: 7 } as Express.Multer.File;
      repository.findByChecksum.mockResolvedValue(null);
      repository.create.mockResolvedValue(document);
    });

    it('removes the entry and the file when the conversion cannot be started', async () => {
      addPdfConversionJob.mockRejectedValue(failure);

      await expect(service.uploadDocument(ownerId, {}, upload, 'letter.docx')).rejects.toBe(
        failure,
      );

      expect(repository.deleteById).toHaveBeenCalledWith(id);
      const stored = await storage.resolveFilePath(id, '.docx', StorageBucket.UPLOAD);
      expect(existsSync(stored)).toBe(false);
    });

    it('removes the entry when the file cannot be stored', async () => {
      jest.spyOn(storage, 'moveFileToBucket').mockRejectedValue(failure);

      await expect(service.uploadDocument(ownerId, {}, upload, 'letter.docx')).rejects.toBe(
        failure,
      );

      expect(repository.deleteById).toHaveBeenCalledWith(id);
      expect(existsSync(upload.path)).toBe(false);
    });

    it('keeps the file and the first error when the entry cannot be removed', async () => {
      addPdfConversionJob.mockRejectedValue(failure);
      repository.deleteById.mockRejectedValue(new Error('database unavailable'));

      await expect(service.uploadDocument(ownerId, {}, upload, 'letter.docx')).rejects.toBe(
        failure,
      );

      const stored = await storage.resolveFilePath(id, '.docx', StorageBucket.UPLOAD);
      expect(existsSync(stored)).toBe(true);
    });
  });

  describe('download', () => {
    it('returns the original file', async () => {
      repository.findByIdForOwner.mockResolvedValue(document);
      const path = await storage.writeBufferToBucket(
        Buffer.from('content'),
        id,
        '.docx',
        StorageBucket.UPLOAD,
      );

      await expect(service.getDocumentFile(ownerId, id)).resolves.toEqual({
        path,
        mimeType: document.mimeType,
        name: 'letter.docx',
      });
    });

    it('returns the archive with a PDF file name', async () => {
      repository.findByIdForOwner.mockResolvedValue(document);
      const path = await storage.writeBufferToBucket(
        Buffer.from('pdf'),
        id,
        '.pdf',
        StorageBucket.ARCHIVE,
      );

      await expect(service.getDocumentArchive(ownerId, id)).resolves.toEqual({
        path,
        name: 'letter.pdf',
      });
    });

    it('returns the thumbnail', async () => {
      repository.findThumbnailStateForOwner.mockResolvedValue({ id, hasThumbnail: true });
      const path = await storage.writeBufferToBucket(
        Buffer.from('webp'),
        id,
        '.webp',
        StorageBucket.THUMBS,
      );

      await expect(service.getDocumentThumbnailPath(ownerId, id)).resolves.toBe(path);
    });

    it('reports a missing thumbnail', async () => {
      repository.findThumbnailStateForOwner.mockResolvedValue({ id, hasThumbnail: false });

      await expect(service.getDocumentThumbnailPath(ownerId, id)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('reports files that are missing on disk', async () => {
      repository.findByIdForOwner.mockResolvedValue(document);
      repository.findThumbnailStateForOwner.mockResolvedValue({ id, hasThumbnail: true });

      await expect(service.getDocumentFile(ownerId, id)).rejects.toThrow(/^File for document/);
      await expect(service.getDocumentArchive(ownerId, id)).rejects.toThrow(
        /^Archive for document/,
      );
      await expect(service.getDocumentThumbnailPath(ownerId, id)).rejects.toThrow(
        /^Thumbnail for document/,
      );
    });

    it('reports documents the owner does not have', async () => {
      const calls = [
        () => service.getDocumentById(ownerId, id),
        () => service.getDocumentFile(ownerId, id),
        () => service.getDocumentArchive(ownerId, id),
        () => service.getDocumentThumbnailPath(ownerId, id),
      ];

      for (const call of calls) await expect(call()).rejects.toBeInstanceOf(NotFoundException);
      expect(repository.findByIdForOwner).toHaveBeenCalledWith(id, ownerId);
      expect(repository.findThumbnailStateForOwner).toHaveBeenCalledWith(id, ownerId);
    });
  });

  it('serializes document details', async () => {
    // PostgreSQL returns bigint columns as strings.
    repository.findByIdForOwner.mockResolvedValue({ ...document, size: '7' });

    await expect(service.getDocumentById(ownerId, id)).resolves.toEqual({
      id,
      checksum: { type: 'Buffer', data: [...document.checksum] },
      name: 'letter.docx',
      title: null,
      documentDate: null,
      tags: [],
      notes: null,
      customFields: [],
      extension: '.docx',
      size: 7,
      mimeType: document.mimeType,
      ownerId,
      fileCreatedAt: '2026-08-01T00:00:00.000Z',
      createdAt: '2026-08-02T00:00:00.000Z',
      hasThumbnail: false,
      processingState: 'processing',
      failedSteps: [],
      folderId: null,
      textContent: null,
    });
  });

  it('lists documents without their text or checksum', async () => {
    repository.findAll.mockResolvedValue([document]);

    const [summary] = await service.getAllDocuments(ownerId);

    expect(repository.findAll).toHaveBeenCalledWith(ownerId);
    expect(summary).toMatchObject({ id, name: 'letter.docx', size: 7 });
    expect(summary).not.toHaveProperty('textContent');
    expect(summary).not.toHaveProperty('checksum');
  });
});
