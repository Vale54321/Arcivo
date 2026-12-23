import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { DatabaseError } from 'pg';
import { LoggingService } from 'logging/logging.service';
import { TagRepository } from '../tag.repository';
import { TagService } from '../tag.service';

jest.mock('kysely', () => ({ Kysely: class Kysely {} }));

const ownerId = '22222222-2222-4222-8222-222222222222';
const id = '11111111-1111-4111-8111-111111111111';
const tag = { id, name: 'Steuer', color: 'blue', description: null, documentCount: '3' };

describe(TagService.name, () => {
  const repository = {
    findAll: jest.fn(),
    findByIdForOwner: jest.fn(),
    countForOwner: jest.fn(),
    create: jest.fn(),
    updateForOwner: jest.fn(),
    deleteForOwner: jest.fn(),
  };
  const service = new TagService(
    repository as unknown as TagRepository,
    { setContext: jest.fn(), log: jest.fn() } as unknown as LoggingService,
  );

  beforeEach(() => jest.resetAllMocks());

  it('creates tags for the user and returns the count as a number', async () => {
    repository.create.mockResolvedValue(id);
    repository.findByIdForOwner.mockResolvedValue(tag);

    await expect(service.create(ownerId, { name: 'Steuer', color: 'blue' })).resolves.toEqual({
      ...tag,
      documentCount: 3,
    });
    expect(repository.create).toHaveBeenCalledWith({
      name: 'Steuer',
      color: 'blue',
      description: null,
      ownerId,
    });
  });

  it('reports a name that is already in use', async () => {
    const error = Object.assign(new DatabaseError('duplicate', 0, 'error'), { code: '23505' });
    repository.create.mockRejectedValue(error);
    repository.updateForOwner.mockRejectedValue(error);

    await expect(service.create(ownerId, { name: 'Steuer', color: 'blue' })).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(service.update(ownerId, id, { name: 'Steuer' })).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('reports tags that do not exist or belong to someone else', async () => {
    repository.updateForOwner.mockResolvedValue(false);
    repository.deleteForOwner.mockResolvedValue(false);
    repository.countForOwner.mockResolvedValue(1);

    await expect(service.update(ownerId, id, { color: 'red' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.delete(ownerId, id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.assertOwned(ownerId, [id])).resolves.toBeUndefined();
    await expect(service.assertOwned(ownerId, [id, ownerId])).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
