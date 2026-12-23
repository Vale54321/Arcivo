import { Global, Module } from '@nestjs/common';
import { CryptoModule } from 'common/crypto/crypto.module';
import { DatabaseModule } from 'database/database.module';
import { LoggingModule } from 'logging/logging.module';
import { SettingsController } from './settings.controller';
import { SettingsRepository } from './settings.repository';
import { SettingsService } from './settings.service';

@Global()
@Module({
  imports: [CryptoModule, DatabaseModule, LoggingModule],
  controllers: [SettingsController],
  providers: [SettingsRepository, SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
