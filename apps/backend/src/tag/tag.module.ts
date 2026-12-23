import { Module } from '@nestjs/common';
import { DatabaseModule } from 'database/database.module';
import { LoggingModule } from 'logging/logging.module';
import { TagController } from './tag.controller';
import { TagRepository } from './tag.repository';
import { TagService } from './tag.service';

@Module({
  imports: [DatabaseModule, LoggingModule],
  controllers: [TagController],
  providers: [TagRepository, TagService],
  exports: [TagService],
})
export class TagModule {}
