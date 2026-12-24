import { Processor } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Logger } from '@nestjs/common';
import { StorageService } from 'storage/storage.service';
import { DocumentRepository } from 'document/document.repository';
import { DocumentJobData } from '../interfaces/job-data.interface';
import { StorageBucket } from 'storage/storage.interface';
import { Poppler } from 'node-poppler';
import { QUEUES } from '../job.constants';
import { DocumentTaskService } from '../document-task.service';
import { DocumentTaskProcessor } from './document-task.processor';

@Processor(QUEUES.TEXT_EXTRACTION)
export class TextExtractionProcessor extends DocumentTaskProcessor {
  protected readonly logger = new Logger(TextExtractionProcessor.name);
  protected readonly type = 'text';
  private readonly poppler = new Poppler();
  constructor(
    private readonly documentRepository: DocumentRepository,
    private readonly storageService: StorageService,
    taskService: DocumentTaskService,
  ) {
    super(taskService);
  }

  protected async run(job: Job<DocumentJobData>): Promise<void> {
    const { documentId } = job.data;
    this.logger.log(`Processing text extraction job ${job.id}: ${documentId}`);
    try {
      const { documentId } = job.data;

      const doc = await this.documentRepository.findById(documentId);
      if (!doc) throw new Error(`Document ${documentId} not found`);

      const archiveFile = await this.storageService.resolveFilePath(
        documentId,
        '.pdf',
        StorageBucket.ARCHIVE,
      );

      const options = {
        maintainLayout: true,
        quiet: true,
      };

      const result = await this.poppler.pdfToText(archiveFile, undefined, options);
      const pages = result.split('\x0c').filter((page) => page.trim().length > 0);
      const fullText = pages.map((page, i) => `[PAGE ${i + 1}]\n${page.trimEnd()}`).join('\n\n');

      await this.documentRepository.update(documentId, {
        textContent: fullText,
      });
      this.logger.log(`Text extracted for document ${documentId}: ${fullText.length} characters`);
    } catch (error: unknown) {
      const extractionError = error instanceof Error ? error : new Error(String(error));
      this.logger.error(
        `Failed to extract text for document ${documentId}: ${extractionError.message}`,
        extractionError.stack,
      );
      throw extractionError;
    }
  }
}
