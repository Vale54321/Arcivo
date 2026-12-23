import { Inject, Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import type { SettingKey } from '@arcivo/api-contracts';
import { Database } from 'database/database.types';

@Injectable()
export class SettingsRepository {
  constructor(@Inject(Kysely) private readonly db: Kysely<Database>) {}

  async findAll(): Promise<{ key: string; value: string }[]> {
    return await this.db.selectFrom('settings').select(['key', 'value']).execute();
  }

  /** Saves all changes or none. `null` removes the saved value. */
  async save(changes: ReadonlyMap<SettingKey, string | null>): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      for (const [key, value] of changes) {
        if (value === null) {
          await trx.deleteFrom('settings').where('key', '=', key).execute();
          continue;
        }
        await trx
          .insertInto('settings')
          .values({ key, value })
          .onConflict((conflict) =>
            conflict.column('key').doUpdateSet({ value, updatedAt: new Date() }),
          )
          .execute();
      }
    });
  }
}
