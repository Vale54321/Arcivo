import { Module } from '@nestjs/common';
import { DatabaseModule } from 'database/database.module';
import { EventModule } from 'events/event.module';
import { FolderModule } from 'folder/folder.module';
import { JobModule } from 'jobs/job.module';
import { GotenbergProcessor } from 'jobs/processors/gotenberg.processor';
import { TextExtractionProcessor } from 'jobs/processors/text-extraction.processor';
import { ThumbnailProcessor } from 'jobs/processors/thumbnail.processor';
import { TrashCleanupProcessor } from 'jobs/processors/trash-cleanup.processor';
import { LoggingModule } from 'logging/logging.module';
import { StorageModule } from 'storage/storage.module';
import { TagModule } from 'tag/tag.module';
import { DocumentController } from './document.controller';
import { DocumentFilterRepository } from './document-filter.repository';
import { DocumentRepository } from './document.repository';
import { DocumentService } from './document.service';
import { DocumentUploadInterceptor } from './interceptors/document-upload.interceptor';
import { FileHashService } from './services/file-hash.service';
import { TrashService } from './trash.service';

@Module({
  imports: [
    DatabaseModule,
    StorageModule,
    EventModule,
    FolderModule,
    JobModule,
    LoggingModule,
    TagModule,
  ],
  controllers: [DocumentController],
  providers: [
    DocumentService,
    TrashService,
    DocumentRepository,
    DocumentFilterRepository,
    DocumentUploadInterceptor,
    FileHashService,
    GotenbergProcessor,
    ThumbnailProcessor,
    TextExtractionProcessor,
    TrashCleanupProcessor,
  ],
  exports: [DocumentService],
})
export class DocumentModule {}
