import { OnWorkerEvent, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import type { DocumentTaskType } from '@arcivo/api-contracts';
import { DocumentTaskService } from '../document-task.service';
import type { DocumentJobData } from '../interfaces/job-data.interface';

/** A processing step of a document whose state is saved in the database. */
export abstract class DocumentTaskProcessor extends WorkerHost {
  protected abstract readonly logger: Logger;
  protected abstract readonly type: DocumentTaskType;

  constructor(private readonly taskService: DocumentTaskService) {
    super();
  }

  protected abstract run(job: Job<DocumentJobData>): Promise<void>;

  async process(job: Job<DocumentJobData>): Promise<void> {
    const key = { documentId: job.data.documentId, type: this.type };
    await this.taskService.started(key, job);
    await this.run(job);
    await this.taskService.completed(key);
  }

  /** Also covers jobs that BullMQ gives up because the backend stopped while they ran. */
  @OnWorkerEvent('failed')
  async onFailed(job: Job<DocumentJobData> | undefined, error: Error): Promise<void> {
    if (!job) return;
    const key = { documentId: job.data.documentId, type: this.type };
    try {
      await this.taskService.failed(key, job, error);
    } catch (cause) {
      // The recovery notices later that the job is gone.
      this.logger.error(`Could not save the failure of job ${job.id}`, cause);
    }
  }
}
