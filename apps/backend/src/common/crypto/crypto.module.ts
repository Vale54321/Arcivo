import { Module } from '@nestjs/common';
import { SecretBoxService } from './secret-box.service';

@Module({
  providers: [SecretBoxService],
  exports: [SecretBoxService],
})
export class CryptoModule {}
