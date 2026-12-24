import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { unlink } from 'node:fs/promises';
import { access } from 'node:fs/promises';
import { constants } from 'node:fs';
import 'multer';
import { BaseService } from 'logging/base.service';
import { LoggingService } from 'logging/logging.service';
import {
  acceptsDocuments,
  type AddToSavedSearchResponse,
  type DocumentFilter,
  type DocumentMatchType,
  type DocumentPageQuery,
  type DocumentPageResponse,
  type DocumentResponse,
  type DocumentSearchResultResponse,
  type DocumentSummaryResponse,
  type DocumentUploadRequest,
  type DocumentUploadResponse,
  type DocumentYearsResponse,
  type UpdateDocumentRequest,
} from '@arcivo/api-contracts';
import { FileHashService } from './services/file-hash.service';
import { getMimeType } from './utils/file-type';
import { DocumentRepository, type DocumentWithTags } from './document.repository';
import { DocumentFilterRepository, type FilteredDocument } from './document-filter.repository';
import { toSummaryResponse } from './utils/document-response';
import { StorageService } from 'storage/storage.service';
import { StorageBucket } from 'storage/storage.interface';
import { basename, extname } from 'node:path';
import { DocumentTaskService } from 'jobs/document-task.service';
import { JobService } from 'jobs/job.service';
import { TagService } from 'tag/tag.service';

/** More than anyone reads in the search dialog. The document list shows all matches. */
const MAX_SEARCH_RESULTS = 50;

/** As many as are visible in the picture of a folder. */
const MAX_PREVIEWS = 3;

@Injectable()
export class DocumentService extends BaseService {
  constructor(
    private documentRepository: DocumentRepository,
    private jobService: JobService,
    private storageService: StorageService,
    loggingService: LoggingService,
    private readonly fileHashService: FileHashService,
    private readonly tagService: TagService,
    private readonly filterRepository: DocumentFilterRepository,
    private readonly taskService: DocumentTaskService,
  ) {
    super(loggingService);
  }
  async uploadDocument(
    ownerId: string,
    dto: DocumentUploadRequest,
    file: Express.Multer.File,
    filename: string,
  ): Promise<DocumentUploadResponse> {
    this.logger.log(`Processing document: ${filename}`);

    const mimeType = getMimeType(filename);
    const extension = extname(filename).toLowerCase();

    const checksum = await this.fileHashService.getSha1(file.path);
    const fileDate = dto.fileCreatedAt ? new Date(dto.fileCreatedAt) : new Date();

    this.logger.debug(`Temp name: ${file.path}`);
    this.logger.debug(`File name: ${filename}`);
    this.logger.debug(`File MIME type: ${mimeType}`);
    this.logger.debug(`File extension: ${extension}`);
    this.logger.debug(`File size: ${file.size} bytes`);
    this.logger.debug(`File checksum: ${checksum}`);
    this.logger.debug(`File created at: ${fileDate.toISOString()}`);

    const existing = await this.resolveExistingUpload(ownerId, checksum);
    if (existing) {
      await this.deleteTempFile(file.path);
      return existing;
    }

    let createdId: string | undefined;
    try {
      const documentEntry = await this.documentRepository.create({
        checksum: checksum,
        name: filename,
        extension: extension,
        size: file.size,
        mimeType: mimeType,
        ownerId,
        fileCreatedAt: fileDate,
      });

      const id = documentEntry.id;
      createdId = id;
      this.logger.debug(`Created document in DB: ${id}`);

      const finalPath = await this.storageService.moveFileToBucket(
        file.path,
        id,
        extension,
        StorageBucket.UPLOAD,
      );

      this.logger.log(`Document ${id} uploaded and stored at ${finalPath}`);

      await this.jobService.addPdfConversionJob(id);

      return { status: 'created', id: id };
    } catch (error) {
      await this.deleteTempFile(file.path);
      if (createdId) await this.undoUpload(createdId, extension);

      if (error instanceof Error) {
        this.logger.error(`Failed to process ${filename}: ${error.message}`, error.stack);
      } else {
        this.logger.error(`Failed to process ${filename}: ${String(error)}`);
      }
      throw error;
    }
  }

  /**
   * Answers an upload whose content is already stored. A matching document in
   * the trash is restored instead of being reported as a duplicate.
   */
  async resolveExistingUpload(
    ownerId: string,
    checksum: string,
  ): Promise<DocumentUploadResponse | null> {
    const existing = await this.documentRepository.findByChecksum(ownerId, checksum);
    if (!existing) return null;

    if (
      existing.deletedAt &&
      (await this.documentRepository.restoreForOwner(existing.id, ownerId))
    ) {
      this.logger.log(`Restored document ${existing.id} from trash on repeated upload`);
      return { status: 'restored', id: existing.id };
    }

    this.logger.log(`Duplicate checksum hit: ${existing.id}`);
    return { status: 'duplicate', id: existing.id };
  }

  async getDocumentById(ownerId: string, id: string): Promise<DocumentResponse> {
    const doc = await this.documentRepository.findByIdForOwner(id, ownerId);
    if (!doc) throw new NotFoundException(`Document ${id} not found`);
    return this.toDocumentResponse(doc);
  }

  async getDocumentThumbnailPath(ownerId: string, id: string): Promise<string> {
    const doc = await this.documentRepository.findThumbnailStateForOwner(id, ownerId);
    if (!doc) throw new NotFoundException(`Document ${id} not found`);
    if (!doc.hasThumbnail) {
      throw new NotFoundException(`Thumbnail for document ${id} not found`);
    }

    const thumbnailPath = await this.storageService.resolveFilePath(
      id,
      '.webp',
      StorageBucket.THUMBS,
    );

    await this.ensureFileExists(thumbnailPath, `Thumbnail for document ${id} not found`);

    return thumbnailPath;
  }

  async getDocumentFile(
    ownerId: string,
    id: string,
  ): Promise<{ path: string; mimeType: string; name: string }> {
    const doc = await this.documentRepository.findByIdForOwner(id, ownerId);
    if (!doc) throw new NotFoundException(`Document ${id} not found`);

    const filePath = await this.storageService.resolveFilePath(
      id,
      doc.extension,
      StorageBucket.UPLOAD,
    );
    await this.ensureFileExists(filePath, `File for document ${id} not found`);

    return {
      path: filePath,
      mimeType: doc.mimeType,
      name: doc.name,
    };
  }

  async getDocumentArchive(ownerId: string, id: string): Promise<{ path: string; name: string }> {
    const doc = await this.documentRepository.findByIdForOwner(id, ownerId);
    if (!doc) throw new NotFoundException(`Document ${id} not found`);

    const archivePath = await this.storageService.resolveFilePath(
      id,
      '.pdf',
      StorageBucket.ARCHIVE,
    );
    await this.ensureFileExists(archivePath, `Archive for document ${id} not found`);

    return {
      path: archivePath,
      name: `${basename(doc.name, doc.extension)}.pdf`,
    };
  }

  async getAllDocuments(ownerId: string): Promise<DocumentSummaryResponse[]> {
    this.logger.log('Fetching all documents');
    return (await this.documentRepository.findAll(ownerId)).map((document) =>
      toSummaryResponse(document),
    );
  }

  async updateDocument(
    ownerId: string,
    id: string,
    dto: UpdateDocumentRequest,
  ): Promise<DocumentResponse> {
    if (Object.keys(dto).length === 0) {
      throw new BadRequestException('At least one document field is required');
    }

    if (dto.tagIds) await this.tagService.assertOwned(ownerId, dto.tagIds);

    const updated = await this.documentRepository.updateMetadataForOwner(id, ownerId, dto);
    if (!updated) throw new NotFoundException(`Document ${id} not found`);
    return await this.getDocumentById(ownerId, id);
  }

  async retryProcessing(ownerId: string, id: string): Promise<void> {
    const document = await this.documentRepository.findByIdForOwner(id, ownerId);
    if (!document) throw new NotFoundException(`Document ${id} not found`);
    await this.taskService.retryFailed(ownerId, id);
  }

  /**
   * Without this, the entry of a failed upload would block its content: every
   * further upload would be reported as a duplicate.
   */
  private async undoUpload(id: string, extension: string): Promise<void> {
    try {
      // The entry goes first. If that fails, it keeps its file.
      await this.documentRepository.deleteById(id);
      await this.storageService.deleteFromBucket(id, extension, StorageBucket.UPLOAD);
    } catch (error) {
      this.logger.error(`Failed to undo the upload of document ${id}: ${String(error)}`);
    }
  }

  private async deleteTempFile(filePath: string): Promise<void> {
    try {
      await unlink(filePath);
      this.logger.debug(`Deleted temp upload: ${filePath}`);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        this.logger.warn(`Failed to delete temp upload: ${filePath}`);
      }
    }
  }

  /** A quick search for suggestions. Matches in the title or filename come first. */
  async searchDocuments(ownerId: string, query: string): Promise<DocumentSearchResultResponse[]> {
    const term = query.trim();
    this.logger.log(`Searching documents for: "${term}"`);

    const ids = await this.filterRepository.findQuickMatches(ownerId, term, MAX_SEARCH_RESULTS);
    if (ids.length === 0) throw new NotFoundException(`No documents found for: "${term}"`);

    const documents = await this.filterRepository.findSummaries(ownerId, ids, term);
    return documents.map((document) => this.toSearchResult(document));
  }

  async filterDocuments(
    ownerId: string,
    { cursor, limit, timeZone, ...filter }: DocumentPageQuery,
  ): Promise<DocumentPageResponse> {
    const [ids, total] = await Promise.all([
      // One more than needed shows whether there is another page.
      this.filterRepository.findPage(ownerId, filter, { cursor, limit: limit + 1, timeZone }),
      cursor ? null : this.filterRepository.count(ownerId, filter, timeZone),
    ]);
    const pageIds = ids.slice(0, limit);
    const documents = await this.filterRepository.findSummaries(ownerId, pageIds, filter.q);

    return {
      items: documents.map((document) => {
        const result = this.toSearchResult(document);
        return filter.q ? result : { ...result, matchType: null };
      }),
      total,
      nextCursor: ids.length > limit ? (pageIds.at(-1) ?? null) : null,
    };
  }

  async getYears(
    ownerId: string,
    { cursor: _cursor, limit: _limit, timeZone, ...filter }: DocumentPageQuery,
  ): Promise<DocumentYearsResponse> {
    const years = await this.filterRepository.countByYear(ownerId, filter, timeZone);
    return years.map(({ year, documentCount }) => ({
      year,
      documentCount: Number(documentCount),
    }));
  }

  /** How many documents match, and a few of them to show. */
  async summarize(
    ownerId: string,
    filter: DocumentFilter,
    timeZone: string,
  ): Promise<{ documentCount: number; previewIds: string[] }> {
    const [documentCount, previewIds] = await Promise.all([
      this.filterRepository.count(ownerId, filter, timeZone),
      this.filterRepository.findPreviewIds(ownerId, filter, timeZone, MAX_PREVIEWS),
    ]);
    return { documentCount, previewIds };
  }

  /**
   * Gives a document the tags of the filter, so that it matches. Changes nothing
   * if it would still not match because of another condition.
   */
  async addToFilter(
    ownerId: string,
    id: string,
    filter: DocumentFilter,
    timeZone: string,
  ): Promise<AddToSavedSearchResponse> {
    const { tags, tagMode: _tagMode, ...conditions } = filter;
    if (!tags || !acceptsDocuments(filter)) {
      throw new ConflictException('Only searches with definite tags accept documents');
    }
    await this.tagService.assertOwned(ownerId, tags);

    const document = await this.documentRepository.findByIdForOwner(id, ownerId);
    if (!document) throw new NotFoundException(`Document ${id} not found`);
    if (!(await this.filterRepository.matches(ownerId, id, conditions, timeZone))) {
      throw new ConflictException('The document does not meet the other conditions');
    }

    const addedTagIds = await this.documentRepository.addTagsForOwner(id, ownerId, tags);
    const updated = await this.documentRepository.findByIdForOwner(id, ownerId);
    if (!addedTagIds || !updated) throw new NotFoundException(`Document ${id} not found`);
    return { document: toSummaryResponse(updated), addedTagIds };
  }

  private toSearchResult({
    matchesName,
    matchesContent,
    ...document
  }: FilteredDocument): DocumentSearchResultResponse {
    let matchType: DocumentMatchType = 'metadata';
    if (matchesName && matchesContent) matchType = 'both';
    else if (matchesName) matchType = 'filename';
    else if (matchesContent) matchType = 'content';

    return { ...toSummaryResponse(document), matchType };
  }

  private async ensureFileExists(filePath: string, message: string): Promise<void> {
    try {
      await access(filePath, constants.F_OK);
    } catch {
      throw new NotFoundException(message);
    }
  }

  private toDocumentResponse(document: DocumentWithTags): DocumentResponse {
    return {
      ...toSummaryResponse(document),
      checksum: document.checksum.toJSON(),
      extension: document.extension,
      ownerId: document.ownerId,
      textContent: document.textContent,
      notes: document.notes,
      customFields: document.customFields,
    };
  }
}
