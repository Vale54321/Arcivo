import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { DocumentTaskService } from 'jobs/document-task.service';
import { JobService } from 'jobs/job.service';
import { LoggingService } from 'logging/logging.service';
import { StorageService } from 'storage/storage.service';
import { DocumentFilterRepository } from '../document-filter.repository';
import { DocumentRepository, type DocumentWithTags } from '../document.repository';
import { DocumentService } from '../document.service';
import { TagService } from 'tag/tag.service';
import { FileHashService } from '../services/file-hash.service';

jest.mock('kysely', () => ({ Kysely: class Kysely {} }));

describe(DocumentService.name, () => {
  const retryFailed = jest.fn();
  let service: DocumentService;
  let updateMetadataForOwner: jest.MockedFunction<DocumentRepository['updateMetadataForOwner']>;
  let findByIdForOwner: jest.MockedFunction<DocumentRepository['findByIdForOwner']>;
  let assertOwned: jest.MockedFunction<TagService['assertOwned']>;
  let findByChecksum: jest.MockedFunction<DocumentRepository['findByChecksum']>;
  let restoreForOwner: jest.MockedFunction<DocumentRepository['restoreForOwner']>;
  let addTagsForOwner: jest.MockedFunction<DocumentRepository['addTagsForOwner']>;

  const filterRepository = {
    findPage: jest.fn(),
    findQuickMatches: jest.fn(),
    findSummaries: jest.fn(),
    count: jest.fn(),
    matches: jest.fn(),
  };

  const document: DocumentWithTags = {
    id: '11111111-1111-4111-8111-111111111111',
    checksum: Buffer.from('checksum'),
    name: 'invoice.pdf',
    extension: '.pdf',
    size: 1,
    mimeType: 'application/pdf',
    ownerId: '22222222-2222-4222-8222-222222222222',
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
    tags: [],
  };

  beforeEach(() => {
    for (const mock of Object.values(filterRepository)) mock.mockReset();
    updateMetadataForOwner = jest.fn();
    findByIdForOwner = jest.fn();
    assertOwned = jest.fn();
    findByChecksum = jest.fn();
    restoreForOwner = jest.fn();
    addTagsForOwner = jest.fn();
    const repository = {
      updateMetadataForOwner,
      findByIdForOwner,
      findByChecksum,
      restoreForOwner,
      addTagsForOwner,
    } as unknown as DocumentRepository;
    const loggingService = {
      setContext: jest.fn(),
      log: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      debug: jest.fn(),
      verbose: jest.fn(),
    } as unknown as LoggingService;

    service = new DocumentService(
      repository,
      {} as JobService,
      {} as StorageService,
      loggingService,
      {} as FileHashService,
      { assertOwned } as unknown as TagService,
      filterRepository as unknown as DocumentFilterRepository,
      { retryFailed } as unknown as DocumentTaskService,
    );
  });

  it('only retries documents of the owner', async () => {
    findByIdForOwner.mockResolvedValueOnce(document);
    await service.retryProcessing(document.ownerId, document.id);
    expect(retryFailed).toHaveBeenCalledWith(document.ownerId, document.id);

    findByIdForOwner.mockResolvedValueOnce(undefined);
    await expect(service.retryProcessing('someone else', document.id)).rejects.toThrow('not found');
    expect(retryFailed).toHaveBeenCalledTimes(1);
  });

  it('updates the metadata and returns the document', async () => {
    const metadata = { title: 'Stromrechnung', documentDate: '2026-08-03', tagIds: [document.id] };
    updateMetadataForOwner.mockResolvedValue(true);
    findByIdForOwner.mockResolvedValue({ ...document, title: 'Stromrechnung' });

    const updated = await service.updateDocument(document.ownerId, document.id, metadata);

    expect(updated).toMatchObject({ name: 'invoice.pdf', title: 'Stromrechnung' });
    expect(assertOwned).toHaveBeenCalledWith(document.ownerId, [document.id]);
    expect(updateMetadataForOwner).toHaveBeenCalledWith(document.id, document.ownerId, metadata);
  });

  it('does not change anything when a tag is unknown', async () => {
    assertOwned.mockRejectedValue(new BadRequestException());

    await expect(
      service.updateDocument(document.ownerId, document.id, { title: 'A', tagIds: [document.id] }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(updateMetadataForOwner).not.toHaveBeenCalled();
  });

  it('reports a document that cannot be updated', async () => {
    updateMetadataForOwner.mockResolvedValue(false);

    await expect(
      service.updateDocument(document.ownerId, document.id, { title: 'A' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it.each([
    [true, true, 'both'],
    [true, false, 'filename'],
    [false, true, 'content'],
    [false, false, 'metadata'],
  ])(
    'tells where a search matches (name: %s, content: %s)',
    async (matchesName, matchesContent, matchType) => {
      filterRepository.findQuickMatches.mockResolvedValue([document.id]);
      filterRepository.findSummaries.mockResolvedValue([
        { ...document, matchesName, matchesContent },
      ]);

      const [result] = await service.searchDocuments(document.ownerId, ' strom ');

      expect(filterRepository.findQuickMatches).toHaveBeenCalledWith(document.ownerId, 'strom', 50);
      expect(result).toMatchObject({ id: document.id, matchType });
      expect(result).not.toHaveProperty('matchesName');
    },
  );

  it('reports a search without results', async () => {
    filterRepository.findQuickMatches.mockResolvedValue([]);

    await expect(service.searchDocuments(document.ownerId, 'x')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('returns the first page with the total and a cursor', async () => {
    const other = { ...document, id: '33333333-3333-4333-8333-333333333333' };
    const found = { ...document, matchesName: false, matchesContent: false };
    filterRepository.findPage.mockResolvedValue([document.id, other.id]);
    filterRepository.count.mockResolvedValue(2);
    filterRepository.findSummaries.mockResolvedValue([found]);

    const page = await service.filterDocuments(document.ownerId, {
      types: ['pdf'],
      limit: 1,
      timeZone: 'UTC',
    });

    expect(filterRepository.findPage).toHaveBeenCalledWith(
      document.ownerId,
      { types: ['pdf'] },
      { cursor: undefined, limit: 2, timeZone: 'UTC' },
    );
    expect(filterRepository.findSummaries).toHaveBeenCalledWith(
      document.ownerId,
      [document.id],
      undefined,
    );
    expect(page).toMatchObject({
      items: [{ id: document.id, matchType: null }],
      total: 2,
      nextCursor: document.id,
    });
  });

  it('does not count again on the last page', async () => {
    filterRepository.findPage.mockResolvedValue([document.id]);
    filterRepository.findSummaries.mockResolvedValue([
      { ...document, matchesName: true, matchesContent: false },
    ]);

    const page = await service.filterDocuments(document.ownerId, {
      q: 'invoice',
      cursor: document.id,
      limit: 1,
      timeZone: 'UTC',
    });

    expect(filterRepository.count).not.toHaveBeenCalled();
    expect(page).toMatchObject({
      items: [{ matchType: 'filename' }],
      total: null,
      nextCursor: null,
    });
  });

  it('rejects an empty metadata update', async () => {
    await expect(service.updateDocument(document.ownerId, document.id, {})).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(updateMetadataForOwner).not.toHaveBeenCalled();
  });

  it('gives a document the tags of a filter if it meets the other conditions', async () => {
    const filter = { tags: [document.id], tagMode: 'all' as const, q: 'invoice' };
    findByIdForOwner.mockResolvedValue(document);
    filterRepository.matches.mockResolvedValue(true);
    addTagsForOwner.mockResolvedValue([document.id]);

    const added = await service.addToFilter(document.ownerId, document.id, filter, 'UTC');

    expect(added).toMatchObject({ document: { id: document.id }, addedTagIds: [document.id] });
    expect(assertOwned).toHaveBeenCalledWith(document.ownerId, [document.id]);
    expect(filterRepository.matches).toHaveBeenCalledWith(
      document.ownerId,
      document.id,
      { q: 'invoice' },
      'UTC',
    );
  });

  it('gives no tags to a document that would still not match', async () => {
    findByIdForOwner.mockResolvedValue(document);
    filterRepository.matches.mockResolvedValue(false);

    await expect(
      service.addToFilter(document.ownerId, document.id, { tags: [document.id], q: 'x' }, 'UTC'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(addTagsForOwner).not.toHaveBeenCalled();
  });

  it('accepts an upload with unknown content', async () => {
    findByChecksum.mockResolvedValue(null);

    await expect(service.resolveExistingUpload(document.ownerId, 'ab')).resolves.toBeNull();
  });

  it('reports an upload of an existing document as a duplicate', async () => {
    findByChecksum.mockResolvedValue({ id: document.id, deletedAt: null });

    await expect(service.resolveExistingUpload(document.ownerId, 'ab')).resolves.toEqual({
      status: 'duplicate',
      id: document.id,
    });
    expect(restoreForOwner).not.toHaveBeenCalled();
  });

  it('restores a trashed document when it is uploaded again', async () => {
    findByChecksum.mockResolvedValue({ id: document.id, deletedAt: new Date() });
    restoreForOwner.mockResolvedValue(true);

    await expect(service.resolveExistingUpload(document.ownerId, 'ab')).resolves.toEqual({
      status: 'restored',
      id: document.id,
    });
    expect(restoreForOwner).toHaveBeenCalledWith(document.id, document.ownerId);
  });
});
