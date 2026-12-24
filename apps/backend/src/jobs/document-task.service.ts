import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import type { Job } from 'bullmq';
import { APP_EVENTS, type DocumentTaskResponse } from '@arcivo/api-contracts';
import { EventService } from 'events/event.service';
import {
  DocumentTaskKey,
  DocumentTaskRepository,
  UnfinishedTask,
} from './document-task.repository';
import {
  TASK_OVERDUE_MS,
  TASK_RECOVERY_GRACE_MS,
  TASK_RECOVERY_INTERVAL_MS,
} from './job.constants';
import { JobService } from './job.service';

const MAX_LISTED_TASKS = 500;
const RECOVERY_BATCH_SIZE = 100;

/**
 * Keeps the state of the processing steps in PostgreSQL. BullMQ runs them, but
 * its jobs in Valkey are only a queue that may get lost.
 */
@Injectable()
export class DocumentTaskService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(DocumentTaskService.name);
  private timer?: NodeJS.Timeout;
  private recovering = false;

  constructor(
    private readonly tasks: DocumentTaskRepository,
    private readonly jobService: JobService,
    private readonly eventService: EventService,
  ) {}

  onApplicationBootstrap(): void {
    // Not a repeated BullMQ job, because that would be lost together with the others.
    this.timer = setInterval(() => void this.recover(), TASK_RECOVERY_INTERVAL_MS);
    this.timer.unref();
    // Not awaited, so that an unreachable Valkey does not block the API startup.
    void this.recover();
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
  }

  async getUnfinishedTasks(ownerId: string, now = Date.now()): Promise<DocumentTaskResponse[]> {
    const tasks = await this.tasks.findUnfinishedForOwner(ownerId, MAX_LISTED_TASKS);
    return tasks.map(({ createdAt, updatedAt, ...task }) => ({
      ...task,
      overdue: task.status !== 'failed' && now - updatedAt.getTime() > TASK_OVERDUE_MS,
      createdAt: createdAt.toISOString(),
      updatedAt: updatedAt.toISOString(),
    }));
  }

  /** Runs only the failed steps again. A repeated conversion starts the steps after it. */
  async retryFailed(ownerId: string, documentId: string): Promise<void> {
    const types = await this.tasks.requeueFailedForOwner(documentId, ownerId);
    for (const type of types) {
      try {
        await this.jobService.addToQueue({ documentId, type });
      } catch (error) {
        // The task is saved as queued, so the recovery adds the job later.
        this.logger.error(`Could not queue ${type} of document ${documentId}`, error);
      }
    }
    if (types.length > 0) {
      this.logger.log(`Retrying ${types.join(', ')} of document ${documentId}`);
    }
  }

  async started(key: DocumentTaskKey, job: Job): Promise<void> {
    await this.tasks.markActive(key, job.attemptsMade + 1);
  }

  async completed(key: DocumentTaskKey): Promise<void> {
    await this.tasks.markCompleted(key);
    await this.publishIfFinished(key.documentId);
  }

  /** Has to be called after BullMQ has decided whether the job runs again. */
  async failed(key: DocumentTaskKey, job: Job, error: Error): Promise<void> {
    if (!job.finishedOn) {
      await this.tasks.markWaitingForRetry(key, error.message);
      return;
    }
    await this.tasks.markFailed(key, error.message);
    await this.publishIfFinished(key.documentId);
  }

  /** Finds steps whose job is missing, for example after Valkey lost its data. */
  async recover(now = Date.now()): Promise<void> {
    if (this.recovering) return;
    this.recovering = true;
    try {
      const before = new Date(now - TASK_RECOVERY_GRACE_MS);
      const added = await this.tasks.addMissingConversions(before);
      if (added > 0) this.logger.warn(`${added} documents were never processed`);

      const tasks = await this.tasks.findUnchangedSince(before);
      for (let start = 0; start < tasks.length; start += RECOVERY_BATCH_SIZE) {
        await Promise.all(
          tasks.slice(start, start + RECOVERY_BATCH_SIZE).map((task) => this.recoverTask(task)),
        );
      }
    } catch (error) {
      this.logger.error('Could not look for missing jobs', error);
    } finally {
      this.recovering = false;
    }
  }

  private async recoverTask(task: UnfinishedTask): Promise<void> {
    if (await this.jobService.hasJob(task)) return;
    const { documentId, type } = task;

    if (task.status === 'queued') {
      this.logger.warn(
        `The job for ${type} of document ${documentId} was missing, adding it again`,
      );
      await this.jobService.enqueue(task);
      return;
    }
    // Not repeated automatically, because this document may be what stopped the backend.
    const interrupted = await this.tasks.markInterrupted(task, 'The job disappeared while running');
    if (!interrupted) return;
    this.logger.error(`The job for ${type} of document ${documentId} disappeared while running`);
    await this.publishIfFinished(documentId);
  }

  private async publishIfFinished(documentId: string): Promise<void> {
    const processing = await this.tasks.findProcessing(documentId);
    // The document may have been deleted in the meantime.
    if (!processing || processing.processingState === 'processing') return;
    const { ownerId, processingState, failedSteps } = processing;
    this.eventService.publish(ownerId, APP_EVENTS.DOCUMENT_PROCESSING_FINISHED, {
      documentId,
      processingState,
      failedSteps,
    });
  }
}
