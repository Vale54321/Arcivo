import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Header,
  Param,
  Patch,
  Post,
  Req,
  StreamableFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
  Query,
} from '@nestjs/common';
import {
  ApiBody,
  ApiBearerAuth,
  ApiConsumes,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from 'auth/decorators/current-user.decorator';
import { JwtAuthGuard } from 'auth/guards/jwt-auth.guard';
import type { AuthenticatedUser } from 'auth/interfaces/authenticated-user.interface';
import { createReadStream } from 'node:fs';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import 'multer';
import {
  documentPageQuerySchema,
  documentTagCountsQuerySchema,
  documentSearchQuerySchema,
  documentUploadRequestSchema,
  idParamsSchema,
  updateDocumentRequestSchema,
  type DocumentPageQuery,
  type DocumentPageResponse,
  type DocumentTagCountsQuery,
  type DocumentTagCountsResponse,
  type DocumentResponse,
  type DocumentSearchQuery,
  type DocumentSearchResultResponse,
  type DocumentSummaryResponse,
  type DocumentTaskResponse,
  type DocumentUploadRequest as DocumentUploadMetadataRequest,
  type DocumentUploadResponse,
  type IdParams,
  type TrashedDocumentResponse,
  type UpdateDocumentRequest,
} from '@arcivo/api-contracts';
import { ZodValidationPipe } from 'common/pipes/zod-validation.pipe';
import {
  DocumentUploadInterceptor,
  type DocumentUploadRequest,
} from './interceptors/document-upload.interceptor';
import { DocumentTaskService } from 'jobs/document-task.service';
import { DocumentService } from './document.service';
import { TrashService } from './trash.service';
import { ApiFilterQueries } from './decorators/api-filter-queries.decorator';
import { contentDisposition } from './utils/filename';

@Controller('document')
@ApiTags('documents')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
export class DocumentController {
  constructor(
    private service: DocumentService,
    private trashService: TrashService,
    private taskService: DocumentTaskService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Upload a document' })
  @ApiConsumes('multipart/form-data')
  @ApiHeader({
    name: 'x-arcivo-checksum',
    required: false,
    description: 'SHA-1 checksum used to detect duplicate uploads',
  })
  @ApiHeader({
    name: 'x-arcivo-filename',
    required: true,
    description: 'URL-encoded original filename',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['documentData'],
      properties: {
        documentData: { type: 'string', format: 'binary' },
        fileCreatedAt: {
          type: 'string',
          format: 'date-time',
          nullable: true,
          example: '2026-07-27T17:16:04.000Z',
        },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Upload result' })
  @ApiResponse({ status: 400, description: 'Missing file or invalid metadata' })
  @ApiResponse({ status: 415, description: 'Unsupported document type' })
  @UseInterceptors(
    DocumentUploadInterceptor,
    FileFieldsInterceptor([{ name: 'documentData', maxCount: 1 }], {
      dest: './temp/uploads',
    }),
  )
  async uploadDocument(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFiles() files: { documentData?: Express.Multer.File[] },
    @Body(new ZodValidationPipe(documentUploadRequestSchema))
    dto: DocumentUploadMetadataRequest,
    @Req() req: DocumentUploadRequest,
  ): Promise<DocumentUploadResponse> {
    const file = files.documentData?.[0];

    if (!file) throw new BadRequestException('No file uploaded');
    if (!req.arcivoFilename) {
      throw new BadRequestException('Missing x-arcivo-filename header');
    }

    return this.service.uploadDocument(user.id, dto, file, req.arcivoFilename);
  }

  @Get()
  @ApiOperation({ summary: 'List all documents' })
  @ApiResponse({ status: 200, description: 'Documents returned' })
  async getAll(@CurrentUser() user: AuthenticatedUser): Promise<DocumentSummaryResponse[]> {
    return await this.service.getAllDocuments(user.id);
  }

  @Get('filter')
  @ApiOperation({
    summary: 'List documents page by page, with filters',
    description:
      'All filters are optional and must all apply. Lists are separated by commas, dates are inclusive.',
  })
  @ApiFilterQueries()
  @ApiResponse({ status: 200, description: 'Page of documents returned' })
  @ApiResponse({ status: 400, description: 'Invalid filter' })
  async filter(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(documentPageQuerySchema)) query: DocumentPageQuery,
  ): Promise<DocumentPageResponse> {
    return await this.service.filterDocuments(user.id, query);
  }

  @Get('filter/tags')
  @ApiOperation({
    summary: 'Count the tags of all documents that match the filters',
    description: 'Takes the same filters as the list of documents. The most used tags come first.',
  })
  @ApiFilterQueries()
  @ApiResponse({ status: 200, description: 'Tag counts returned' })
  @ApiResponse({ status: 400, description: 'Invalid filter' })
  async countTags(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(documentTagCountsQuerySchema)) query: DocumentTagCountsQuery,
  ): Promise<DocumentTagCountsResponse> {
    return await this.service.countTags(user.id, query);
  }

  @Get('search')
  @ApiOperation({ summary: 'Search documents, at most 50 results' })
  @ApiQuery({
    name: 'q',
    required: true,
    description: 'Text to find in the title, filename, tags, notes, custom fields or content',
  })
  @ApiResponse({ status: 200, description: 'Search results returned' })
  async search(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(documentSearchQuerySchema))
    query: DocumentSearchQuery,
  ): Promise<DocumentSearchResultResponse[]> {
    return await this.service.searchDocuments(user.id, query.q);
  }

  @Get('trash')
  @ApiOperation({ summary: 'List documents in the trash' })
  @ApiResponse({ status: 200, description: 'Trashed documents returned' })
  async getTrash(@CurrentUser() user: AuthenticatedUser): Promise<TrashedDocumentResponse[]> {
    return await this.trashService.getTrashedDocuments(user.id);
  }

  @Post('trash/:id/restore')
  @ApiOperation({ summary: 'Restore a document from the trash' })
  @ApiParam({ name: 'id', description: 'Document UUID' })
  @ApiResponse({ status: 204, description: 'Document restored' })
  @ApiResponse({ status: 404, description: 'Document not found in trash' })
  @HttpCode(204)
  async restoreDocument(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(idParamsSchema)) params: IdParams,
  ): Promise<void> {
    await this.trashService.restore(user.id, params.id);
  }

  @Delete('trash')
  @ApiOperation({ summary: 'Permanently delete all documents in the trash' })
  @ApiResponse({ status: 204, description: 'Trash emptied' })
  @ApiResponse({ status: 500, description: 'Some documents could not be deleted' })
  @HttpCode(204)
  async emptyTrash(@CurrentUser() user: AuthenticatedUser): Promise<void> {
    await this.trashService.emptyTrash(user.id);
  }

  @Delete('trash/:id')
  @ApiOperation({ summary: 'Permanently delete a document from the trash' })
  @ApiParam({ name: 'id', description: 'Document UUID' })
  @ApiResponse({ status: 204, description: 'Document permanently deleted' })
  @ApiResponse({ status: 404, description: 'Document not found in trash' })
  @HttpCode(204)
  async deletePermanently(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(idParamsSchema)) params: IdParams,
  ): Promise<void> {
    await this.trashService.deletePermanently(user.id, params.id);
  }

  @Get('tasks')
  @ApiOperation({
    summary: 'List processing steps that are not completed',
    description: 'At most 500, failed ones first. `overdue` marks steps without progress.',
  })
  @ApiResponse({ status: 200, description: 'Processing steps returned' })
  async getTasks(@CurrentUser() user: AuthenticatedUser): Promise<DocumentTaskResponse[]> {
    return await this.taskService.getUnfinishedTasks(user.id);
  }

  @Post(':id/retry')
  @ApiOperation({
    summary: 'Run the failed processing steps of a document again',
    description: 'Does nothing if no step has failed.',
  })
  @ApiParam({ name: 'id', description: 'Document UUID' })
  @ApiResponse({ status: 204, description: 'Failed steps queued' })
  @ApiResponse({ status: 404, description: 'Document not found' })
  @HttpCode(204)
  async retryProcessing(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(idParamsSchema)) params: IdParams,
  ): Promise<void> {
    await this.service.retryProcessing(user.id, params.id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a document by ID' })
  @ApiParam({ name: 'id', description: 'Document UUID' })
  @ApiResponse({ status: 200, description: 'Document returned' })
  @ApiResponse({ status: 404, description: 'Document not found' })
  async getById(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(idParamsSchema)) params: IdParams,
  ): Promise<DocumentResponse> {
    return await this.service.getDocumentById(user.id, params.id);
  }

  @Get(':id/file')
  @ApiOperation({ summary: 'Download the original document' })
  @ApiParam({ name: 'id', description: 'Document UUID' })
  async getFile(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(idParamsSchema)) params: IdParams,
  ): Promise<StreamableFile> {
    const documentFile = await this.service.getDocumentFile(user.id, params.id);
    const stream = createReadStream(documentFile.path);

    return new StreamableFile(stream, {
      type: documentFile.mimeType,
      disposition: contentDisposition(documentFile.name),
    });
  }

  @Get(':id/archive')
  @ApiOperation({ summary: 'Download the PDF archive' })
  @ApiParam({ name: 'id', description: 'Document UUID' })
  async getArchive(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(idParamsSchema)) params: IdParams,
  ): Promise<StreamableFile> {
    const archiveFile = await this.service.getDocumentArchive(user.id, params.id);
    const stream = createReadStream(archiveFile.path);

    return new StreamableFile(stream, {
      type: 'application/pdf',
      disposition: contentDisposition(archiveFile.name),
    });
  }

  @Get(':id/thumbnail')
  @ApiOperation({ summary: 'Get a document thumbnail' })
  @ApiParam({ name: 'id', description: 'Document UUID' })
  @Header('Content-Type', 'image/webp')
  async getThumbnail(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(idParamsSchema)) params: IdParams,
  ): Promise<StreamableFile> {
    const thumbnailPath = await this.service.getDocumentThumbnailPath(user.id, params.id);
    const stream = createReadStream(thumbnailPath);
    return new StreamableFile(stream);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Move a document to the trash' })
  @ApiParam({ name: 'id', description: 'Document UUID' })
  @ApiResponse({ status: 204, description: 'Document moved to the trash' })
  @HttpCode(204)
  async deleteDocument(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(idParamsSchema)) params: IdParams,
  ): Promise<void> {
    await this.trashService.moveToTrash(user.id, params.id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update document metadata' })
  @ApiParam({ name: 'id', description: 'Document UUID' })
  @ApiResponse({ status: 200, description: 'Document updated' })
  @ApiResponse({ status: 400, description: 'Invalid metadata or unknown tag' })
  @ApiResponse({ status: 404, description: 'Document not found' })
  async updateDocument(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(idParamsSchema)) params: IdParams,
    @Body(new ZodValidationPipe(updateDocumentRequestSchema))
    dto: UpdateDocumentRequest,
  ): Promise<DocumentResponse> {
    return await this.service.updateDocument(user.id, params.id, dto);
  }
}
