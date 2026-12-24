import { Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import type { DocumentTaskType } from '@arcivo/api-contracts';
import { JOB_OPTS, JOB_TYPES, QUEUES } from './job.constants';
import { DocumentTaskKey, DocumentTaskRepository } from './document-task.repository';
import { DocumentJobData } from './interfaces/job-data.interface';
import { BaseService } from 'logging/base.service';
import { LoggingService } from 'logging/logging.service';

@Injectable()
export class JobService extends BaseService {
  private readonly queues: Record<DocumentTaskType, { queue: Queue; jobType: string }>;

  constructor(
    @InjectQueue(QUEUES.GOTENBERG_CONVERSION) gotenbergQueue: Queue,
    @InjectQueue(QUEUES.THUMBNAIL_PROCESSING) thumbnailQueue: Queue,
    @InjectQueue(QUEUES.TEXT_EXTRACTION) textExtractionQueue: Queue,
    private readonly tasks: DocumentTaskRepository,
    loggingService: LoggingService,
  ) {
    super(loggingService);
    this.queues = {
      conversion: { queue: gotenbergQueue, jobType: JOB_TYPES.CONVERT_TO_PDF },
      thumbnail: { queue: thumbnailQueue, jobType: JOB_TYPES.GENERATE_THUMBNAIL },
      text: { queue: textExtractionQueue, jobType: JOB_TYPES.EXTRACT_TEXT },
    };
  }

  async addPdfConversionJob(documentId: string): Promise<void> {
    this.logger.log(`Adding PDF conversion job for document ${documentId}`);
    await this.enqueue({ documentId, type: 'conversion' });
  }

  async addThumbnailJob(documentId: string): Promise<void> {
    await this.enqueue({ documentId, type: 'thumbnail' });
  }

  async addTextExtractionJob(documentId: string): Promise<void> {
    await this.enqueue({ documentId, type: 'text' });
  }

  /** The database comes first: a saved task without a job is found again, but not the reverse. */
  async enqueue(key: DocumentTaskKey): Promise<void> {
    await this.tasks.markQueued(key);
    await this.addToQueue(key);
  }

  /** Does nothing if the document is already in the queue, because the job IDs are the same. */
  async addToQueue({ documentId, type }: DocumentTaskKey): Promise<void> {
    const { queue, jobType } = this.queues[type];
    const data: DocumentJobData = { documentId };
    await queue.add(jobType, data, { ...JOB_OPTS, jobId: documentId });
  }

  async hasJob({ documentId, type }: DocumentTaskKey): Promise<boolean> {
    return Boolean(await this.queues[type].queue.getJob(documentId));
  }
}
