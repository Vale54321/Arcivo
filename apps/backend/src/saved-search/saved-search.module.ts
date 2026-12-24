import { Module } from '@nestjs/common';
import { DatabaseModule } from 'database/database.module';
import { DocumentModule } from 'document/document.module';
import { LoggingModule } from 'logging/logging.module';
import { SavedSearchController } from './saved-search.controller';
import { SavedSearchRepository } from './saved-search.repository';
import { SavedSearchService } from './saved-search.service';

@Module({
  imports: [DatabaseModule, DocumentModule, LoggingModule],
  controllers: [SavedSearchController],
  providers: [SavedSearchRepository, SavedSearchService],
})
export class SavedSearchModule {}
