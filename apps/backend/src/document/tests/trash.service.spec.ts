import { InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { LoggingService } from 'logging/logging.service';
import { SettingsService } from 'settings/settings.service';
import { StorageBucket } from 'storage/storage.interface';
import { StorageService } from 'storage/storage.service';
import { DocumentRepository } from '../document.repository';
import { TrashService } from '../trash.service';

jest.mock('kysely', () => ({ Kysely: class Kysely {} }));

const ownerId = '22222222-2222-4222-8222-222222222222';
const id = '11111111-1111-4111-8111-111111111111';

describe(TrashService.name, () => {
  const repository = {
    findTrashed: jest.fn(),
    trashForOwner: jest.fn(),
    restoreForOwner: jest.fn(),
    deleteTrashedForOwner: jest.fn(),
    findTrashedIdsForOwner: jest.fn(),
    findIdsTrashedBefore: jest.fn(),
    deleteTrashedBefore: jest.fn(),
  };
  const deleteFromBucket = jest.fn();

  function createService(retentionDays = 30): TrashService {
    return new TrashService(
      repository as unknown as DocumentRepository,
      { deleteFromBucket } as unknown as StorageService,
      { get: () => retentionDays } as unknown as SettingsService,
      { setContext: jest.fn(), log: jest.fn(), error: jest.fn() } as unknown as LoggingService,
    );
  }

  /** The repository deletes the files as part of its transaction. */
  const deletes =
    (document: { id: string; extension: string }) =>
    async (...args: unknown[]) => {
      await (args.at(-1) as (deleted: typeof document) => Promise<void>)(document);
      return document;
    };

  beforeEach(() => jest.resetAllMocks());

  it('keeps the stored files when a document is moved to the trash', async () => {
    repository.trashForOwner.mockResolvedValue(true);

    await createService().moveToTrash(ownerId, id);

    expect(repository.trashForOwner).toHaveBeenCalledWith(id, ownerId);
    expect(deleteFromBucket).not.toHaveBeenCalled();
  });

  it('reports documents that cannot be trashed, restored or deleted', async () => {
    repository.trashForOwner.mockResolvedValue(false);
    repository.restoreForOwner.mockResolvedValue(false);
    repository.deleteTrashedForOwner.mockResolvedValue(undefined);
    const service = createService();

    await expect(service.moveToTrash(ownerId, id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.restore(ownerId, id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.deletePermanently(ownerId, id)).rejects.toBeInstanceOf(NotFoundException);
    expect(deleteFromBucket).not.toHaveBeenCalled();
  });

  it('deletes the stored files on permanent deletion', async () => {
    repository.deleteTrashedForOwner.mockImplementation(deletes({ id, extension: '.docx' }));

    await createService().deletePermanently(ownerId, id);

    expect(deleteFromBucket.mock.calls).toEqual([
      [id, '.webp', StorageBucket.THUMBS],
      [id, '.pdf', StorageBucket.ARCHIVE],
      [id, '.docx', StorageBucket.UPLOAD],
    ]);
  });

  it('empties the trash but keeps documents restored in the meantime', async () => {
    const restoredId = '33333333-3333-4333-8333-333333333333';
    repository.findTrashedIdsForOwner.mockResolvedValue([restoredId, id]);
    repository.deleteTrashedForOwner
      .mockResolvedValueOnce(undefined)
      .mockImplementationOnce(deletes({ id, extension: '.docx' }));

    await createService().emptyTrash(ownerId);

    expect(repository.findTrashedIdsForOwner).toHaveBeenCalledWith(ownerId);
    expect(repository.deleteTrashedForOwner.mock.calls).toEqual([
      [restoredId, ownerId, expect.any(Function)],
      [id, ownerId, expect.any(Function)],
    ]);
    expect(deleteFromBucket.mock.calls).toEqual([
      [id, '.webp', StorageBucket.THUMBS],
      [id, '.pdf', StorageBucket.ARCHIVE],
      [id, '.docx', StorageBucket.UPLOAD],
    ]);
  });

  it('reports documents that could not be deleted but still deletes the others', async () => {
    const failingId = '33333333-3333-4333-8333-333333333333';
    repository.findTrashedIdsForOwner.mockResolvedValue([failingId, id]);
    repository.deleteTrashedForOwner
      .mockRejectedValueOnce(new Error('connection lost'))
      .mockImplementationOnce(deletes({ id, extension: '.pdf' }));

    await expect(createService().emptyTrash(ownerId)).rejects.toBeInstanceOf(
      InternalServerErrorException,
    );

    expect(deleteFromBucket).toHaveBeenCalledTimes(3);
    expect(deleteFromBucket).toHaveBeenCalledWith(id, '.pdf', StorageBucket.UPLOAD);
  });

  it('reports files that cannot be deleted and keeps the original', async () => {
    repository.deleteTrashedForOwner.mockImplementation(deletes({ id, extension: '.docx' }));
    deleteFromBucket.mockRejectedValue(new Error('permission denied'));

    await expect(createService().deletePermanently(ownerId, id)).rejects.toThrow(
      'permission denied',
    );

    expect(deleteFromBucket).not.toHaveBeenCalledWith(id, '.docx', StorageBucket.UPLOAD);
  });

  it('continues the cleanup after a document that cannot be deleted', async () => {
    const lockedId = '33333333-3333-4333-8333-333333333333';
    repository.findIdsTrashedBefore.mockResolvedValue([lockedId, id]);
    repository.deleteTrashedBefore
      .mockImplementationOnce(deletes({ id: lockedId, extension: '.pdf' }))
      .mockImplementationOnce(deletes({ id, extension: '.pdf' }));
    deleteFromBucket.mockRejectedValueOnce(new Error('permission denied'));

    await expect(createService().purgeExpired()).resolves.toBe(1);

    expect(deleteFromBucket).toHaveBeenCalledWith(id, '.pdf', StorageBucket.UPLOAD);
  });

  it('purges expired documents but keeps those restored in the meantime', async () => {
    const restoredId = '33333333-3333-4333-8333-333333333333';
    repository.findIdsTrashedBefore.mockResolvedValue([restoredId, id]);
    repository.deleteTrashedBefore
      .mockResolvedValueOnce(undefined)
      .mockImplementationOnce(deletes({ id, extension: '.pdf' }));

    const purged = await createService(30).purgeExpired(new Date('2026-12-31T00:00:00.000Z'));

    const cutoff = new Date('2026-12-01T00:00:00.000Z');
    expect(purged).toBe(1);
    expect(repository.findIdsTrashedBefore).toHaveBeenCalledWith(cutoff);
    expect(repository.deleteTrashedBefore).toHaveBeenCalledWith(id, cutoff, expect.any(Function));
    expect(deleteFromBucket).toHaveBeenCalledTimes(3);
    expect(deleteFromBucket).not.toHaveBeenCalledWith(
      restoredId,
      expect.anything(),
      expect.anything(),
    );
  });

  it('never purges when the retention is disabled', async () => {
    await expect(createService(0).purgeExpired()).resolves.toBe(0);
    expect(repository.findIdsTrashedBefore).not.toHaveBeenCalled();
  });

  it.each([
    [30, '2026-12-31T00:00:00.000Z'],
    [0, null],
  ])('reports the purge date for a retention of %i days', async (retentionDays, purgeAt) => {
    repository.findTrashed.mockResolvedValue([
      {
        id,
        name: 'invoice.pdf',
        title: null,
        documentDate: null,
        tags: [],
        size: '42',
        mimeType: 'application/pdf',
        fileCreatedAt: new Date('2026-08-01T00:00:00.000Z'),
        createdAt: new Date('2026-08-02T00:00:00.000Z'),
        hasThumbnail: true,
        deletedAt: new Date('2026-12-01T00:00:00.000Z'),
      },
    ]);

    await expect(createService(retentionDays).getTrashedDocuments(ownerId)).resolves.toEqual([
      expect.objectContaining({ id, size: 42, deletedAt: '2026-12-01T00:00:00.000Z', purgeAt }),
    ]);
  });
});
