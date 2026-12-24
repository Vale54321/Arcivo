import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  MAX_FOLDER_DEPTH,
  type CreateFolderRequest,
  type FolderResponse,
  type UpdateFolderRequest,
} from '@arcivo/api-contracts';
import { isUniqueViolation } from 'database/database-errors';
import { BaseService } from 'logging/base.service';
import { LoggingService } from 'logging/logging.service';
import { FolderRepository } from './folder.repository';

@Injectable()
export class FolderService extends BaseService {
  constructor(
    private readonly folderRepository: FolderRepository,
    loggingService: LoggingService,
  ) {
    super(loggingService);
  }

  async findAll(ownerId: string): Promise<FolderResponse[]> {
    return (await this.folderRepository.findAll(ownerId)).map((folder) => ({
      ...folder,
      // PostgreSQL counts are bigint values, which pg returns as strings.
      documentCount: Number(folder.documentCount),
    }));
  }

  async create(ownerId: string, dto: CreateFolderRequest): Promise<FolderResponse> {
    if (dto.parentId) await this.assertRoomBelow(ownerId, dto.parentId);
    const id = await this.rejectDuplicateName(() =>
      this.folderRepository.create({ ...dto, parentId: dto.parentId ?? null, ownerId }),
    );
    this.logger.log(`Created folder ${id}`);
    return await this.findById(ownerId, id);
  }

  async update(ownerId: string, id: string, dto: UpdateFolderRequest): Promise<FolderResponse> {
    const updated = await this.rejectDuplicateName(() =>
      this.folderRepository.updateForOwner(id, ownerId, dto),
    );
    if (!updated) throw new NotFoundException(`Folder ${id} not found`);
    return await this.findById(ownerId, id);
  }

  async delete(ownerId: string, id: string): Promise<void> {
    const deleted = await this.folderRepository.deleteForOwner(id, ownerId);
    if (!deleted) throw new NotFoundException(`Folder ${id} not found`);
    this.logger.log(`Deleted folder ${id}`);
  }

  /** Fails if the folder does not exist or belongs to another user. */
  async assertOwned(ownerId: string, id: string): Promise<void> {
    if (!(await this.folderRepository.existsForOwner(id, ownerId))) {
      throw new BadRequestException('Unknown folder');
    }
  }

  private async assertRoomBelow(ownerId: string, parentId: string): Promise<void> {
    const parents = new Map(
      (await this.folderRepository.findAll(ownerId)).map((folder) => [folder.id, folder.parentId]),
    );
    if (!parents.has(parentId)) throw new BadRequestException('Unknown folder');

    let depth = 1;
    for (let id = parents.get(parentId); id; id = parents.get(id)) depth += 1;
    if (depth >= MAX_FOLDER_DEPTH) {
      throw new BadRequestException(`Folders can only be nested ${MAX_FOLDER_DEPTH} levels deep`);
    }
  }

  private async findById(ownerId: string, id: string): Promise<FolderResponse> {
    const folder = (await this.findAll(ownerId)).find((entry) => entry.id === id);
    if (!folder) throw new NotFoundException(`Folder ${id} not found`);
    return folder;
  }

  private async rejectDuplicateName<T>(write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('A folder with this name already exists there');
      }
      throw error;
    }
  }
}
