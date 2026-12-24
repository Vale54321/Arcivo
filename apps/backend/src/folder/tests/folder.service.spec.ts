import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { DatabaseError } from 'pg';
import { LoggingService } from 'logging/logging.service';
import { FolderRepository } from '../folder.repository';
import { FolderService } from '../folder.service';

jest.mock('kysely', () => ({ Kysely: class Kysely {} }));

const ownerId = '22222222-2222-4222-8222-222222222222';

function folder(id: string, parentId: string | null = null) {
  return { id, parentId, name: id, color: 'blue', pinned: false, documentCount: '3' };
}

describe(FolderService.name, () => {
  const repository = {
    findAll: jest.fn(),
    existsForOwner: jest.fn(),
    create: jest.fn(),
    updateForOwner: jest.fn(),
    deleteForOwner: jest.fn(),
  };
  const service = new FolderService(
    repository as unknown as FolderRepository,
    { setContext: jest.fn(), log: jest.fn() } as unknown as LoggingService,
  );

  beforeEach(() => jest.resetAllMocks());

  it('creates folders for the user and returns the count as a number', async () => {
    repository.create.mockResolvedValue('house');
    repository.findAll.mockResolvedValue([folder('house')]);

    await expect(service.create(ownerId, { name: 'house', color: 'blue' })).resolves.toEqual({
      ...folder('house'),
      documentCount: 3,
    });
    expect(repository.create).toHaveBeenCalledWith({
      name: 'house',
      color: 'blue',
      parentId: null,
      ownerId,
    });
  });

  it('allows three levels, but not a fourth', async () => {
    repository.findAll.mockResolvedValue([
      folder('house'),
      folder('energy', 'house'),
      folder('power', 'energy'),
    ]);
    repository.create.mockResolvedValue('power');
    const data = { name: 'power', color: 'blue' } as const;

    await expect(service.create(ownerId, { ...data, parentId: 'energy' })).resolves.toBeDefined();
    await expect(service.create(ownerId, { ...data, parentId: 'power' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(repository.create).toHaveBeenCalledTimes(1);
  });

  it('does not create a folder in an unknown one', async () => {
    repository.findAll.mockResolvedValue([]);

    await expect(
      service.create(ownerId, { name: 'power', color: 'blue', parentId: 'foreign' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('reports a name that is already in use', async () => {
    const error = Object.assign(new DatabaseError('duplicate', 0, 'error'), { code: '23505' });
    repository.create.mockRejectedValue(error);
    repository.updateForOwner.mockRejectedValue(error);

    await expect(service.create(ownerId, { name: 'A', color: 'blue' })).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(service.update(ownerId, 'house', { name: 'A' })).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('reports folders that do not exist or belong to someone else', async () => {
    repository.updateForOwner.mockResolvedValue(false);
    repository.deleteForOwner.mockResolvedValue(false);
    repository.existsForOwner.mockResolvedValue(false);

    await expect(service.update(ownerId, 'x', { pinned: true })).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.delete(ownerId, 'x')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.assertOwned(ownerId, 'x')).rejects.toBeInstanceOf(BadRequestException);
  });
});
