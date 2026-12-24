import { Module } from '@nestjs/common';
import { DatabaseModule } from 'database/database.module';
import { LoggingModule } from 'logging/logging.module';
import { FolderController } from './folder.controller';
import { FolderRepository } from './folder.repository';
import { FolderService } from './folder.service';

@Module({
  imports: [DatabaseModule, LoggingModule],
  controllers: [FolderController],
  providers: [FolderRepository, FolderService],
  exports: [FolderService],
})
export class FolderModule {}
