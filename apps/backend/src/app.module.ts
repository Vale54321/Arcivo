import { Module } from '@nestjs/common';
import { join } from 'path';
import { ServeStaticModule } from '@nestjs/serve-static';
import { AppConfigModule } from './config/config.module';
import { DocumentModule } from './document/document.module';
import { EventModule } from './events/event.module';
import { SettingsModule } from './settings/settings.module';
import { TagModule } from './tag/tag.module';
import { UserModule } from './user/user.module';
import { AuthModule } from './auth/auth.module';

@Module({
  imports: [
    AppConfigModule,
    SettingsModule,
    ServeStaticModule.forRoot({
      rootPath: join(__dirname, 'client'),
      exclude: ['/api/{*any}'],
    }),
    EventModule,
    AuthModule,
    DocumentModule,
    TagModule,
    UserModule,
  ],
})
export class AppModule {}
