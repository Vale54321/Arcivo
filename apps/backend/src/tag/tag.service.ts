import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { CreateTagRequest, TagResponse, UpdateTagRequest } from '@arcivo/api-contracts';
import { isUniqueViolation } from 'database/database-errors';
import { BaseService } from 'logging/base.service';
import { LoggingService } from 'logging/logging.service';
import { TagRepository, type TagWithCount } from './tag.repository';

@Injectable()
export class TagService extends BaseService {
  constructor(
    private readonly tagRepository: TagRepository,
    loggingService: LoggingService,
  ) {
    super(loggingService);
  }

  async findAll(ownerId: string): Promise<TagResponse[]> {
    return (await this.tagRepository.findAll(ownerId)).map((tag) => this.toResponse(tag));
  }

  async create(ownerId: string, dto: CreateTagRequest): Promise<TagResponse> {
    const id = await this.rejectDuplicateName(() =>
      this.tagRepository.create({ ...dto, description: dto.description ?? null, ownerId }),
    );
    this.logger.log(`Created tag ${id}`);
    return await this.findById(ownerId, id);
  }

  async update(ownerId: string, id: string, dto: UpdateTagRequest): Promise<TagResponse> {
    const updated = await this.rejectDuplicateName(() =>
      this.tagRepository.updateForOwner(id, ownerId, dto),
    );
    if (!updated) throw new NotFoundException(`Tag ${id} not found`);
    return await this.findById(ownerId, id);
  }

  async delete(ownerId: string, id: string): Promise<void> {
    const deleted = await this.tagRepository.deleteForOwner(id, ownerId);
    if (!deleted) throw new NotFoundException(`Tag ${id} not found`);
    this.logger.log(`Deleted tag ${id}`);
  }

  /** Fails if one of the tags does not exist or belongs to another user. */
  async assertOwned(ownerId: string, ids: string[]): Promise<void> {
    if ((await this.tagRepository.countForOwner(ids, ownerId)) !== ids.length) {
      throw new BadRequestException('Unknown tag');
    }
  }

  private async findById(ownerId: string, id: string): Promise<TagResponse> {
    const tag = await this.tagRepository.findByIdForOwner(id, ownerId);
    if (!tag) throw new NotFoundException(`Tag ${id} not found`);
    return this.toResponse(tag);
  }

  private toResponse(tag: TagWithCount): TagResponse {
    // PostgreSQL counts are bigint values, which pg returns as strings.
    return { ...tag, documentCount: Number(tag.documentCount) };
  }

  private async rejectDuplicateName<T>(write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('A tag with this name already exists');
      }
      throw error;
    }
  }
}
