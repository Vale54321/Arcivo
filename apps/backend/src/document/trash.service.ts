import { Injectable, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import type { TrashedDocumentResponse } from '@arcivo/api-contracts';
import { BaseService } from 'logging/base.service';
import { LoggingService } from 'logging/logging.service';
import { SettingsService } from 'settings/settings.service';
import { StorageBucket } from 'storage/storage.interface';
import { StorageService } from 'storage/storage.service';
import { DocumentRepository } from './document.repository';
import { toSummaryResponse } from './utils/document-response';

const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class TrashService extends BaseService {
  constructor(
    private readonly documentRepository: DocumentRepository,
    private readonly storageService: StorageService,
    private readonly settings: SettingsService,
    loggingService: LoggingService,
  ) {
    super(loggingService);
  }

  /** Days a document stays in the trash; 0 keeps it until it is deleted manually. */
  get retentionDays(): number {
    return this.settings.get('documents.trashRetentionDays');
  }

  async getTrashedDocuments(ownerId: string): Promise<TrashedDocumentResponse[]> {
    const documents = await this.documentRepository.findTrashed(ownerId);
    const { retentionDays } = this;

    return documents.map(({ deletedAt, ...document }) => ({
      ...toSummaryResponse(document),
      deletedAt: deletedAt.toISOString(),
      purgeAt:
        retentionDays > 0
          ? new Date(deletedAt.getTime() + retentionDays * DAY_MS).toISOString()
          : null,
    }));
  }

  async moveToTrash(ownerId: string, id: string): Promise<void> {
    const trashed = await this.documentRepository.trashForOwner(id, ownerId);
    if (!trashed) throw new NotFoundException('Document not found');
    this.logger.log(`Moved document ${id} to trash`);
  }

  async restore(ownerId: string, id: string): Promise<void> {
    const restored = await this.documentRepository.restoreForOwner(id, ownerId);
    if (!restored) throw new NotFoundException('Document not found in trash');
    this.logger.log(`Restored document ${id} from trash`);
  }

  async deletePermanently(ownerId: string, id: string): Promise<void> {
    const deleted = await this.documentRepository.deleteTrashedForOwner(id, ownerId, (document) =>
      this.deleteFiles(document.id, document.extension),
    );
    if (!deleted) throw new NotFoundException('Document not found in trash');
    this.logger.log(`Permanently deleted document ${id} and associated files`);
  }

  /** Permanently deletes all documents that are in the owner's trash right now. */
  async emptyTrash(ownerId: string): Promise<void> {
    const ids = await this.documentRepository.findTrashedIdsForOwner(ownerId);
    let deletedCount = 0;
    let failedCount = 0;

    for (const id of ids) {
      try {
        // Finds nothing if the document was restored in the meantime.
        const deleted = await this.documentRepository.deleteTrashedForOwner(
          id,
          ownerId,
          (document) => this.deleteFiles(document.id, document.extension),
        );
        if (deleted) deletedCount += 1;
      } catch (error) {
        // One failure must not keep the other documents in the trash.
        failedCount += 1;
        this.logger.error(`Failed to permanently delete document ${id}: ${String(error)}`);
      }
    }

    this.logger.log(`Emptied trash: permanently deleted ${deletedCount} documents`);
    if (failedCount > 0) {
      throw new InternalServerErrorException(`${failedCount} documents could not be deleted`);
    }
  }

  /** Permanently deletes documents whose retention period is over. */
  async purgeExpired(now = new Date()): Promise<number> {
    const { retentionDays } = this;
    if (retentionDays <= 0) return 0;

    const cutoff = new Date(now.getTime() - retentionDays * DAY_MS);
    const expiredIds = await this.documentRepository.findIdsTrashedBefore(cutoff);
    let purged = 0;

    for (const id of expiredIds) {
      try {
        // The cutoff is checked again on delete, because the document may have
        // been restored in the meantime.
        const deleted = await this.documentRepository.deleteTrashedBefore(id, cutoff, (document) =>
          this.deleteFiles(document.id, document.extension),
        );
        if (deleted) purged += 1;
      } catch (error) {
        // It stays in the trash, so the next cleanup tries again.
        this.logger.error(`Could not purge document ${id}: ${String(error)}`);
      }
    }

    if (purged > 0) this.logger.log(`Purged ${purged} expired documents from trash`);
    return purged;
  }

  /** The original goes last, so that it is still there if another file fails. */
  private async deleteFiles(id: string, extension: string): Promise<void> {
    await this.storageService.deleteFromBucket(id, '.webp', StorageBucket.THUMBS);
    await this.storageService.deleteFromBucket(id, '.pdf', StorageBucket.ARCHIVE);
    await this.storageService.deleteFromBucket(id, extension, StorageBucket.UPLOAD);
  }
}
