import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { loadEnvironment } from './environment';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: (environment) => loadEnvironment(environment),
      envFilePath: ['../../.env', '../.env', '.env'],
    }),
  ],
})
export class AppConfigModule {}
