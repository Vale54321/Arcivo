import { Module, OnModuleInit } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { Chromiumly } from 'chromiumly';
import { EventModule } from 'events/event.module';
import { LoggingModule } from 'logging/logging.module';
import { SettingsService } from 'settings/settings.service';
import { QUEUES } from './job.constants';
import { DocumentTaskRepository } from './document-task.repository';
import { DocumentTaskService } from './document-task.service';
import { JobService } from './job.service';

@Module({
  imports: [
    LoggingModule,
    EventModule,
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        connection: {
          host: configService.get<string>('ARCIVO_REDIS_HOST'),
          port: configService.get<number>('ARCIVO_REDIS_PORT'),
        },
      }),
    }),
    BullModule.registerQueue(
      { name: QUEUES.GOTENBERG_CONVERSION },
      { name: QUEUES.THUMBNAIL_PROCESSING },
      { name: QUEUES.TEXT_EXTRACTION },
      { name: QUEUES.TRASH_CLEANUP },
    ),
  ],
  providers: [JobService, DocumentTaskRepository, DocumentTaskService],
  exports: [BullModule, JobService, DocumentTaskService],
})
export class JobModule implements OnModuleInit {
  constructor(private readonly settings: SettingsService) {}

  onModuleInit(): void {
    this.settings.watch(['documents.gotenbergUrl'], () => {
      Chromiumly.configure({ endpoint: this.settings.get('documents.gotenbergUrl') });
    });
  }
}
