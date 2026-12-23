import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Queue } from 'bullmq';
import { TrashService } from 'document/trash.service';
import { SettingsService } from 'settings/settings.service';
import { JOB_TYPES, QUEUES, TRASH_CLEANUP_INTERVAL_MS } from '../job.constants';

@Processor(QUEUES.TRASH_CLEANUP)
export class TrashCleanupProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(TrashCleanupProcessor.name);

  constructor(
    @InjectQueue(QUEUES.TRASH_CLEANUP) private readonly queue: Queue,
    private readonly trashService: TrashService,
    private readonly settings: SettingsService,
  ) {
    super();
  }

  onApplicationBootstrap(): void {
    this.settings.watch(['documents.trashRetentionDays'], () => {
      // Not awaited, so that an unreachable Redis does not block the API startup.
      void this.updateSchedule().catch((error: unknown) => {
        this.logger.error('Failed to schedule the trash cleanup', error);
      });
    });
  }

  async process(): Promise<void> {
    await this.trashService.purgeExpired();
  }

  private async updateSchedule(): Promise<void> {
    if (this.trashService.retentionDays <= 0) {
      await this.queue.removeJobScheduler(JOB_TYPES.PURGE_TRASH);
      this.logger.log('Automatic trash cleanup is disabled');
      return;
    }

    await this.queue.upsertJobScheduler(
      JOB_TYPES.PURGE_TRASH,
      { every: TRASH_CLEANUP_INTERVAL_MS },
      {
        name: JOB_TYPES.PURGE_TRASH,
        opts: { removeOnComplete: true, removeOnFail: 100 },
      },
    );
    this.logger.log(
      `Documents are deleted after ${this.trashService.retentionDays} days in the trash`,
    );
  }
}
