import { InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LoggingService } from 'logging/logging.service';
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
      { getOrThrow: () => retentionDays } as unknown as ConfigService,
      { setContext: jest.fn(), log: jest.fn(), error: jest.fn() } as unknown as LoggingService,
    );
  }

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
    repository.deleteTrashedForOwner.mockResolvedValue({ id, extension: '.docx' });

    await createService().deletePermanently(ownerId, id);

    expect(deleteFromBucket.mock.calls).toEqual([
      [id, '.docx', StorageBucket.UPLOAD],
      [id, '.webp', StorageBucket.THUMBS],
      [id, '.pdf', StorageBucket.ARCHIVE],
    ]);
  });

  it('empties the trash but keeps documents restored in the meantime', async () => {
    const restoredId = '33333333-3333-4333-8333-333333333333';
    repository.findTrashedIdsForOwner.mockResolvedValue([restoredId, id]);
    repository.deleteTrashedForOwner
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ id, extension: '.docx' });

    await createService().emptyTrash(ownerId);

    expect(repository.findTrashedIdsForOwner).toHaveBeenCalledWith(ownerId);
    expect(repository.deleteTrashedForOwner.mock.calls).toEqual([
      [restoredId, ownerId],
      [id, ownerId],
    ]);
    expect(deleteFromBucket.mock.calls).toEqual([
      [id, '.docx', StorageBucket.UPLOAD],
      [id, '.webp', StorageBucket.THUMBS],
      [id, '.pdf', StorageBucket.ARCHIVE],
    ]);
  });

  it('reports documents that could not be deleted but still deletes the others', async () => {
    const failingId = '33333333-3333-4333-8333-333333333333';
    repository.findTrashedIdsForOwner.mockResolvedValue([failingId, id]);
    repository.deleteTrashedForOwner
      .mockRejectedValueOnce(new Error('connection lost'))
      .mockResolvedValueOnce({ id, extension: '.pdf' });

    await expect(createService().emptyTrash(ownerId)).rejects.toBeInstanceOf(
      InternalServerErrorException,
    );

    expect(deleteFromBucket).toHaveBeenCalledTimes(3);
    expect(deleteFromBucket).toHaveBeenCalledWith(id, '.pdf', StorageBucket.UPLOAD);
  });

  it('purges expired documents but keeps those restored in the meantime', async () => {
    const restoredId = '33333333-3333-4333-8333-333333333333';
    repository.findIdsTrashedBefore.mockResolvedValue([restoredId, id]);
    repository.deleteTrashedBefore
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ id, extension: '.pdf' });

    const purged = await createService(30).purgeExpired(new Date('2026-12-31T00:00:00.000Z'));

    const cutoff = new Date('2026-12-01T00:00:00.000Z');
    expect(purged).toBe(1);
    expect(repository.findIdsTrashedBefore).toHaveBeenCalledWith(cutoff);
    expect(repository.deleteTrashedBefore).toHaveBeenCalledWith(id, cutoff);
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
