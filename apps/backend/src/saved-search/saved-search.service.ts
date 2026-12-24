import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  AddToSavedSearchRequest,
  AddToSavedSearchResponse,
  CreateSavedSearchRequest,
  SavedSearchContentResponse,
  SavedSearchResponse,
  UpdateSavedSearchRequest,
} from '@arcivo/api-contracts';
import { isUniqueViolation } from 'database/database-errors';
import type { SavedSearchEntity } from 'database/database.types';
import { DocumentService } from 'document/document.service';
import { BaseService } from 'logging/base.service';
import { LoggingService } from 'logging/logging.service';
import { SavedSearchRepository } from './saved-search.repository';

@Injectable()
export class SavedSearchService extends BaseService {
  constructor(
    private readonly savedSearchRepository: SavedSearchRepository,
    private readonly documentService: DocumentService,
    loggingService: LoggingService,
  ) {
    super(loggingService);
  }

  async findAll(ownerId: string): Promise<SavedSearchResponse[]> {
    return (await this.savedSearchRepository.findAll(ownerId)).map((search) =>
      this.toResponse(search),
    );
  }

  /** How many documents are in each saved search, and a few of them to show. */
  async getContents(ownerId: string, timeZone: string): Promise<SavedSearchContentResponse[]> {
    const contents: SavedSearchContentResponse[] = [];
    // One after the other, so that many searches do not take all database connections.
    for (const { id, filter } of await this.savedSearchRepository.findAll(ownerId)) {
      contents.push({ id, ...(await this.documentService.summarize(ownerId, filter, timeZone)) });
    }
    return contents;
  }

  /** Puts a document into a saved search by giving it the tags of the search. */
  async addDocument(
    ownerId: string,
    id: string,
    { documentId, timeZone }: AddToSavedSearchRequest,
  ): Promise<AddToSavedSearchResponse> {
    const search = await this.savedSearchRepository.findByIdForOwner(id, ownerId);
    if (!search) throw new NotFoundException(`Saved search ${id} not found`);
    return await this.documentService.addToFilter(ownerId, documentId, search.filter, timeZone);
  }

  async create(ownerId: string, dto: CreateSavedSearchRequest): Promise<SavedSearchResponse> {
    const search = await this.rejectDuplicateName(() =>
      this.savedSearchRepository.create({ ...dto, filter: JSON.stringify(dto.filter), ownerId }),
    );
    this.logger.log(`Created saved search ${search.id}`);
    return this.toResponse(search);
  }

  async update(
    ownerId: string,
    id: string,
    { filter, ...fields }: UpdateSavedSearchRequest,
  ): Promise<SavedSearchResponse> {
    const search = await this.rejectDuplicateName(() =>
      this.savedSearchRepository.updateForOwner(id, ownerId, {
        ...fields,
        ...(filter && { filter: JSON.stringify(filter) }),
      }),
    );
    if (!search) throw new NotFoundException(`Saved search ${id} not found`);
    return this.toResponse(search);
  }

  async delete(ownerId: string, id: string): Promise<void> {
    const deleted = await this.savedSearchRepository.deleteForOwner(id, ownerId);
    if (!deleted) throw new NotFoundException(`Saved search ${id} not found`);
    this.logger.log(`Deleted saved search ${id}`);
  }

  private toResponse(search: SavedSearchEntity): SavedSearchResponse {
    return {
      id: search.id,
      name: search.name,
      filter: search.filter,
      pinned: search.pinned,
      createdAt: search.createdAt.toISOString(),
    };
  }

  private async rejectDuplicateName<T>(write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('A saved search with this name already exists');
      }
      throw error;
    }
  }
}
