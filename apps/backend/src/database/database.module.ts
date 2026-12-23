import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CamelCasePlugin, Kysely, PostgresDialect } from 'kysely';
import { Pool, types } from 'pg';
import { LoggingModule } from 'logging/logging.module';
import { DatabaseMigrationService } from './database-migration.service';
import { Database } from './database.types';

// By default pg turns a calendar date into midnight in the time zone of the
// server, which can be another day in UTC.
types.setTypeParser(types.builtins.DATE, (value) => value);

@Global()
@Module({
  imports: [LoggingModule],
  providers: [
    {
      provide: Kysely,
      inject: [ConfigService],
      useFactory: (configService: ConfigService): Kysely<Database> => {
        const dialect = new PostgresDialect({
          pool: new Pool({
            host: configService.get<string>('ARCIVO_DB_HOST'),
            port: configService.get<number>('ARCIVO_DB_PORT'),
            user: configService.get<string>('ARCIVO_DB_USERNAME'),
            password: configService.get<string>('ARCIVO_DB_PASSWORD'),
            database: configService.get<string>('ARCIVO_DB_DATABASE'),
          }),
        });

        return new Kysely<Database>({
          dialect,
          // pg already parses JSON columns. ParseJSONResultsPlugin would also turn
          // plain text that looks like JSON, such as the title "[2026]", into data.
          plugins: [new CamelCasePlugin()],
        });
      },
    },
    DatabaseMigrationService,
  ],
  exports: [Kysely, DatabaseMigrationService],
})
export class DatabaseModule {}
