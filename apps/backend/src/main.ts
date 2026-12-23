import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { ConfigService } from '@nestjs/config';
import { SettingsService } from 'settings/settings.service';
import { Logger, VersioningType } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

async function bootstrap() {
  const bootLogger = new Logger('Bootstrap');

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });
  // No form data: a form on another website could log people in to the account of
  // an attacker. Browsers only send JSON to another website if it agrees.
  app.useBodyParser('json');
  const configService = app.get(ConfigService<any, true>);
  const settings = app.get(SettingsService);
  // Without it, all clients behind a proxy share one address and therefore one
  // login rate limit. If it is set although clients reach the backend directly,
  // they can forge the X-Forwarded-For header and bypass the limit.
  settings.watch(['general.trustProxy'], () => {
    const trustProxy = settings.get('general.trustProxy');
    app.set('trust proxy', /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy);
  });
  app.enableCors();
  app.setGlobalPrefix('api');
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: '1',
  });

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Arcivo API')
    .setDescription('API documentation for Arcivo')
    .setVersion('1.0')
    .build();
  const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, swaggerDocument);

  const port = configService.get<number>('ARCIVO_PORT');

  bootLogger.log(`Starting server on port ${port}`);
  await app.listen(port);
}
void bootstrap();
